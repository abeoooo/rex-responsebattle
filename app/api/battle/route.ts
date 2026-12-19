// このファイルは何をするか：
// POST /api/battle — 2〜4体の分身を受け取り、レスバと審判の採点を作って返す。
// - 2体なら1対1、3〜4体なら乱戦（全員が同じスレッドで言い合う。ルールは lib/battle.ts）
// - LLM（Claude Haiku 5.5）を1回呼んで、発言と採点をまとめてJSONで生成させる
// - JSONが壊れていたり、AI が断ったり混雑していたりしたら、少し待って最大2回やり直す
// - ダメージと勝敗は LLM ではなく lib/battle.ts で計算する
// - レスバができたあと、LLM にもう1回頼んで要約（200〜300字・コミュニティーノートに出す）を作る（lib/summary.ts）。失敗したら要約なしで返す
// - 環境変数 USE_MOCK=true のときは LLM を呼ばずダミーを返す
// - できたレスバはデータベースに保存して、ほかの人のバトル画面のタイムラインに流す（lib/battleStore.ts）
//   見本のバトル（/battle/demo）のように share: false が届いたときは保存しない
// APIキーはサーバー側（このファイル）でだけ使う。ブラウザ側のコードに書かないこと！

import Anthropic from "@anthropic-ai/sdk";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { NextResponse } from "next/server";
import type { Avatar, Battle, PlayerIndex, Turn } from "@/types";
import { calcDamage, decideWinner, pickTarget, speakerAt } from "@/lib/battle";
import { saveBattle } from "@/lib/battleStore";
import { toPastBattle } from "@/lib/pastBattles";
import { mockTurns, type RawTurn } from "@/lib/mock";
import { MAX_FIGHTERS } from "@/lib/players";
import { ROUNDS, buildUserPrompt, systemPromptFor } from "@/lib/prompt";
import { SUMMARY_RETRY_HINT, buildSummaryPrompt, dataSummary, parseSummary, summarySystemPrompt } from "@/lib/summary";

// Vercel での最大実行時間（秒）。LLM の返答待ちがあるので長めにする
export const maxDuration = 60;

// 使うモデル（安くて速い Claude Haiku 5.5）。環境変数 BATTLE_MODEL で変えられる
const DEFAULT_MODEL = "claude-haiku-5-5";
// AI の返事を待つ時間。これを超えたら、やり直しに回す
const LLM_TIMEOUT_MS = 45_000;

/**
 * レスバの返事の形（JSON スキーマ）。AI はこの形どおりにしか返せないので、JSON が壊れてやり直すことがなくなる。
 * stances（各自の主張）は、台詞より先に書かせて、話がずれないようにするためのもの。画面には出さない
 */
const TURNS_SCHEMA = {
  type: "object",
  properties: {
    stances: {
      type: "array",
      items: {
        type: "object",
        properties: { speaker: { type: "integer" }, claim: { type: "string" } },
        required: ["speaker", "claim"],
        additionalProperties: false,
      },
    },
    turns: {
      type: "array",
      items: {
        type: "object",
        properties: {
          speaker: { type: "integer" },
          target: { type: "integer" },
          text: { type: "string" },
          scores: {
            type: "object",
            properties: { logic: { type: "integer" }, counter: { type: "integer" }, fun: { type: "integer" } },
            required: ["logic", "counter", "fun"],
            additionalProperties: false,
          },
          comment: { type: "string" },
        },
        required: ["speaker", "target", "text", "scores", "comment"],
        additionalProperties: false,
      },
    },
  },
  required: ["stances", "turns"],
  additionalProperties: false,
} as const;

/** 要約の返事の形（JSON スキーマ） */
const SUMMARY_SCHEMA = {
  type: "object",
  properties: { summary: { type: "string" } },
  required: ["summary"],
  additionalProperties: false,
} as const;

export async function POST(req: Request) {
  // ---- 1. リクエストの中身をチェック ----
  let avatars: Avatar[];
  let opening: string;
  let share: boolean; // ほかの人のタイムラインに流すために保存するか
  try {
    const body = await req.json();
    if (!Array.isArray(body?.avatars) || body.avatars.length < 2 || body.avatars.length > MAX_FIGHTERS) throw new Error();
    avatars = body.avatars as Avatar[];
    opening = typeof body?.opening === "string" ? body.opening.trim() : "";
    share = body?.share !== false;
  } catch {
    return NextResponse.json({ error: `avatars（2〜${MAX_FIGHTERS}体の分身）を送ってください` }, { status: 400 });
  }
  if (opening.length < 1 || opening.length > 60) {
    return NextResponse.json({ error: "最初のつぶやきは1〜60文字で入力してください" }, { status: 400 });
  }

  // ---- 2. 発言と採点を用意（モック or LLM）----
  let rawTurns: RawTurn[];
  try {
    if (process.env.USE_MOCK === "true") {
      await new Promise((r) => setTimeout(r, 800)); // 本物っぽく少し待つ
      rawTurns = mockTurns(avatars.length);
    } else {
      rawTurns = await generateWithRetry(avatars, opening);
    }
    // 1レス目は、ユーザーが打ったつぶやきをそのまま使う（speaker 0 = 自分の分身。target は 1）
    rawTurns[0] = { ...rawTurns[0], speaker: 0, target: 1, text: opening };
  } catch (e) {
    console.error("[api/battle]", e);
    return NextResponse.json({ error: "レスバの生成に失敗しました。もう一度試してください。" }, { status: 500 });
  }

  // ---- 3. ダメージと勝敗をコードで計算（ダメージは、言い返した相手 target が受ける）----
  const turns: Turn[] = rawTurns.map((t) => ({
    ...t,
    damage: calcDamage(t.scores, avatars[t.speaker], avatars[t.target]),
  }));
  const battle: Battle = { avatars, turns, winner: decideWinner(turns, avatars.length) };

  // ---- 3.5 レスバの要約（200〜300字）を作って付ける。作れなくてもレスバは返す ----
  battle.summary = await makeSummary(battle);

  // ---- 4. ほかの人のタイムラインに流すため、保存する（返事を返したあとに裏で。失敗してもレスバはそのまま返す）----
  if (share) {
    runInBackground(saveBattle(toPastBattle(battle, opening)).catch((e) => console.error("[api/battle] 保存できませんでした:", e)));
  }
  return NextResponse.json(battle);
}

/** 返事を返したあとも続けたい処理を、サーバーに預ける（預けられない環境では、そのまま裏で動かす） */
function runInBackground(task: Promise<void>): void {
  try {
    getCloudflareContext().ctx.waitUntil(task);
  } catch {
    void task; // 例外は task の中で受け止めてあるので、ここでは何もしない
  }
}

/** やり直す回数の上限（最初の1回とは別に）と、やり直す前に待つ時間 */
const MAX_RETRIES = 2;
const RETRY_WAIT_MS = [1000, 2500];

/**
 * LLM を呼び、やり直せば直るかもしれない失敗（JSONが壊れている・AI が混雑している など）なら、少し待って最大2回やり直す。
 * APIキー間違いなど、やり直しても同じ失敗は、すぐにエラーにする
 */
async function generateWithRetry(avatars: Avatar[], opening: string): Promise<RawTurn[]> {
  for (let attempt = 0; ; attempt++) {
    try {
      return parseTurns(await callLLM(systemPromptFor(avatars.length), buildUserPrompt(avatars, opening), 16000, TURNS_SCHEMA), avatars.length);
    } catch (e) {
      if (!(e instanceof RetryableError) || attempt >= MAX_RETRIES) throw e;
      console.warn(`[api/battle] やり直します（${attempt + 1}回目）:`, e.message);
      await new Promise((resolve) => setTimeout(resolve, RETRY_WAIT_MS[attempt]));
    }
  }
}

/** やり直せば直るかもしれないエラー（JSONが壊れている・AI が断った・AI が混雑している・つながらない） */
class RetryableError extends Error {}

/** やり直せば直るかもしれない HTTP の状態（429 = 呼びすぎ、5xx・529 = Anthropic 側の一時的な不調や混雑） */
const RETRYABLE_STATUS = new Set([408, 429, 500, 502, 503, 504, 529]);

/**
 * レスバの要約を作る（AI）。字数が足りない・形がおかしいときは、「短すぎた」と伝えて作り直す（最大3回）。
 * どれも駄目なら、発言データから作った要約を返す（要約が無いことはない）。USE_MOCK=true のときは AI を呼ばない
 */
async function makeSummary(battle: Battle): Promise<string> {
  if (process.env.USE_MOCK === "true") return dataSummary(battle);
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const prompt = buildSummaryPrompt(battle) + (attempt > 0 ? SUMMARY_RETRY_HINT : "");
      const summary = parseSummary(await callLLM(summarySystemPrompt, prompt, 4000, SUMMARY_SCHEMA));
      if (summary) return summary;
      console.warn(`[api/battle] 要約の字数や形が合わないので、やり直します（${attempt + 1}回目）`);
    } catch (e) {
      console.error("[api/battle] 要約を作れませんでした:", e);
    }
  }
  return dataSummary(battle);
}

/**
 * Claude（Anthropic の Messages API）を呼んで、返事のテキストを返す。system は指示文、user は今回の材料、
 * maxTokens は返事の上限（AI が考える分も含むので、多めにとる）。schema は返事の JSON の形。
 * API キーは環境変数 ANTHROPIC_API_KEY から自動で読む。やり直しはこのファイルの generateWithRetry でやるので、SDK にはさせない
 */
async function callLLM(system: string, user: string, maxTokens: number, schema: Record<string, unknown>): Promise<string> {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("ANTHROPIC_API_KEY が設定されていません（.env.local を確認）");
  const client = new Anthropic({ timeout: LLM_TIMEOUT_MS, maxRetries: 0 });

  let response: Anthropic.Message;
  try {
    response = await client.messages.create({
      model: process.env.BATTLE_MODEL || DEFAULT_MODEL,
      max_tokens: maxTokens,
      system,
      messages: [{ role: "user", content: user }],
      output_config: {
        effort: "low", // 台本を書くだけなので、考える量は少なくてよい（速く・安くなる）
        format: { type: "json_schema", schema }, // 決まった形の JSON で返してもらう
      },
    });
  } catch (e) {
    if (e instanceof Anthropic.APIConnectionError) throw new RetryableError(`Claude につながりませんでした: ${e.message}`);
    if (e instanceof Anthropic.APIError) {
      const message = `Claude API エラー ${e.status}: ${e.message.slice(0, 300)}`;
      throw e.status !== undefined && RETRYABLE_STATUS.has(e.status) ? new RetryableError(message) : new Error(message);
    }
    throw e;
  }

  if (response.stop_reason === "refusal") throw new RetryableError("AI が作成を断りました");
  if (response.stop_reason === "max_tokens") throw new RetryableError("返事が長すぎて途中で切れました");
  const text = response.content
    .filter((block): block is Anthropic.TextBlock => block.type === "text")
    .map((block) => block.text)
    .join("");
  if (!text) throw new RetryableError(`返事が空でした（stop_reason: ${response.stop_reason}）`);
  return text;
}

/** LLM の返答テキストを RawTurn[] に変換。count は人数。形がおかしければ RetryableError を投げる */
function parseTurns(text: string, count: number): RawTurn[] {
  // 前後に余計な文字があっても { ... } の部分だけ取り出す
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end === -1) throw new RetryableError("JSONが見つかりません");

  let data: unknown;
  try {
    data = JSON.parse(text.slice(start, end + 1));
  } catch {
    throw new RetryableError("JSON.parse に失敗");
  }

  const turns = (data as { turns?: unknown })?.turns;
  if (!Array.isArray(turns) || turns.length < ROUNDS * 2) {
    throw new RetryableError("turns の数が足りません");
  }

  const score = (v: unknown) => Math.min(10, Math.max(0, Math.round(Number(v) || 0)));

  let previous: PlayerIndex | null = null; // 直前に話した人
  return turns.slice(0, ROUNDS * 2).map((t, i) => {
    if (typeof t?.text !== "string") throw new RetryableError(`turns[${i}].text がありません`);
    // 話す人は、順番に回る前提で、番号はコード側で決める（AI が書いた speaker は使わない。全員が同じ回数話すように）
    const speaker = speakerAt(i, count);
    // 言い返した相手は AI が決める。おかしければ、直前に話した人にする
    const target = pickTarget(t.target, speaker, previous, count);
    previous = speaker;
    return {
      speaker,
      target,
      text: t.text,
      scores: { logic: score(t.scores?.logic), counter: score(t.scores?.counter), fun: score(t.scores?.fun) },
      comment: typeof t.comment === "string" ? t.comment : "",
    };
  });
}
