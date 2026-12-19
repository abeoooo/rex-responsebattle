// このファイルは何をするか：
// ログインのときに、その人の「人物メモ」（lib/persona.ts）を AI（Claude）に作らせて、データベースに保存する。
// サーバー側（app/api/auth/）からだけ使う。
//
// - 使うモデルは Claude Haiku 5.5（安くて速い）。環境変数 PERSONA_MODEL で変えられる
// - 1人のログインにつき、AI を1回呼ぶ（アイコンの画像を読めなかったときだけ、画像なしでもう1回）
// - アイコンの画像は、こちらのサーバーで Discord から取ってきて、AI に渡す（取れなければ、画像なしで進む）
// - 環境変数 USE_MOCK=true のとき、または API キー（ANTHROPIC_API_KEY）がないときは、何もしない
// - 失敗しても例外は投げない（人物メモなしで進むだけ。ログインや診断は止めない）
// API キーはサーバー側（このファイル）でだけ使う。ブラウザ側のコードに書かないこと！

import Anthropic from "@anthropic-ai/sdk";
import { hintsToText, type ProfileHints } from "@/lib/profileHints";
import {
  DEFAULT_PERSONA_MODEL,
  PERSONA_SCHEMA,
  PERSONA_SYSTEM_PROMPT,
  buildPersonaPrompt,
  iconUrlForVision,
  parsePersona,
  personaToText,
  type Persona,
} from "@/lib/persona";
import { savePersona } from "@/lib/profileStore";

const TIMEOUT_MS = 12_000; // AI の返事を待つ時間（裏の処理は、返事を返してから30秒ほどで打ち切られるので、やり直しを入れても収まる長さにする）
const ICON_TIMEOUT_MS = 5_000; // アイコンの画像を取ってくるのを待つ時間
const MAX_ICON_BYTES = 1_000_000; // アイコンの画像の大きさの上限（ふつうは数十 KB）

/** AI に見せる画像（中身を文字にしたものと、画像の種類） */
export type IconImage = { data: string; mediaType: Anthropic.Base64ImageSource["media_type"] };

const ICON_MEDIA_TYPES: readonly string[] = ["image/png", "image/jpeg", "image/webp", "image/gif"];
const isIconMediaType = (type: string): type is IconImage["mediaType"] => ICON_MEDIA_TYPES.includes(type);

/** 人物メモを作れる状態か（ダミーのモードではなく、API キーがある） */
export const canGeneratePersona = (): boolean => process.env.USE_MOCK !== "true" && Boolean(process.env.ANTHROPIC_API_KEY);

/**
 * アイコンの画像を Discord から取ってくる。取れなければ null（画像なしで進む）。
 * 初期アイコン（だれでも同じなので材料にならない）と、Discord の画像置き場以外の URL は、取りに行かない。
 */
export async function fetchIconImage(hints: ProfileHints, iconUrl: string): Promise<IconImage | null> {
  const url = hints.icon === "default" ? null : iconUrlForVision(iconUrl);
  if (!url) return null;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(ICON_TIMEOUT_MS) });
    if (!res.ok) return null;
    const mediaType = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    if (!isIconMediaType(mediaType)) return null;
    const bytes = await res.arrayBuffer();
    if (bytes.byteLength === 0 || bytes.byteLength > MAX_ICON_BYTES) return null;
    return { data: Buffer.from(bytes).toString("base64"), mediaType };
  } catch (e) {
    console.warn("[persona] アイコンの画像を取れませんでした:", e);
    return null;
  }
}

/** Claude を1回呼んで、人物メモを作らせる。icon を渡すと、アイコンの画像も見せる */
async function callClaude(hints: ProfileHints, guildNames: string[], icon: IconImage | null): Promise<Persona | null> {
  const client = new Anthropic({ timeout: TIMEOUT_MS, maxRetries: 1 }); // APIキーは環境変数 ANTHROPIC_API_KEY から自動で読む
  const prompt = buildPersonaPrompt(hintsToText(hints), guildNames, icon !== null);
  const content: Anthropic.ContentBlockParam[] = [];
  if (icon) content.push({ type: "image", source: { type: "base64", media_type: icon.mediaType, data: icon.data } });
  content.push({ type: "text", text: prompt });

  const response = await client.messages.create({
    model: process.env.PERSONA_MODEL || DEFAULT_PERSONA_MODEL,
    max_tokens: 2000,
    system: PERSONA_SYSTEM_PROMPT,
    messages: [{ role: "user", content }],
    output_config: {
      effort: "low", // 短いメモを作るだけなので、考える量は少なくてよい（安く・速くなる）
      format: { type: "json_schema", schema: PERSONA_SCHEMA }, // 決まった形の JSON で返してもらう
    },
  });

  if (response.stop_reason === "refusal") throw new Error("AI が人物メモの作成を断りました");
  if (response.stop_reason === "max_tokens") throw new Error("返事が長すぎて途中で切れました");

  const text = response.content.find((block): block is Anthropic.TextBlock => block.type === "text")?.text;
  if (!text) throw new Error("返事に文章がありません");
  return parsePersona(JSON.parse(text));
}

/**
 * 材料から人物メモを作る。作れなければ null。
 * アイコンの画像を AI が読めなかったとき（画像がこわれている など）は、画像なしでやり直す。
 */
export async function generatePersona(hints: ProfileHints, guildNames: string[], icon: IconImage | null): Promise<Persona | null> {
  try {
    return await callClaude(hints, guildNames, icon);
  } catch (e) {
    // 画像つきで「リクエストがおかしい」と言われたら、画像が原因のことが多いので、画像なしでもう1回だけ試す
    if (icon && e instanceof Anthropic.BadRequestError) {
      console.warn("[persona] アイコンの画像を使えなかったので、画像なしでやり直します:", e.message);
      return await callClaude(hints, guildNames, null);
    }
    throw e;
  }
}

/**
 * 人物メモを作って、データベースに保存する。失敗しても例外は投げない。
 * ログインの返事を待たせないように、返事を返したあとの裏の処理として呼ぶ（app/api/auth/discord/callback）。
 */
export async function generateAndSavePersona(discordId: string, hints: ProfileHints, guildNames: string[], iconUrl: string): Promise<void> {
  if (!canGeneratePersona()) return;
  try {
    const persona = await generatePersona(hints, guildNames, await fetchIconImage(hints, iconUrl));
    if (persona) await savePersona(discordId, personaToText(persona));
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) {
      console.error("[persona] API キー（ANTHROPIC_API_KEY）が正しくありません");
    } else if (e instanceof Anthropic.RateLimitError) {
      console.warn("[persona] AI が混み合っています。この人の人物メモは作りませんでした");
    } else if (e instanceof Anthropic.APIError) {
      console.error(`[persona] AI の呼び出しに失敗しました（${e.status}）:`, e.message);
    } else {
      console.error("[persona] 人物メモを作れませんでした:", e);
    }
  }
}
