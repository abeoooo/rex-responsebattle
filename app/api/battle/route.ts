// このファイルは何をするか：
// POST /api/battle — 2体の分身と「最初のつぶやき」（1レス目）を受け取り、レスバの続き（2レス目以降）と審判の採点を作って返す。
// - LLM（Google Gemini）を1回呼んで、発言と採点をまとめてJSONで生成させる
// - JSONが壊れていたり、安全フィルタで止められたりしたら1回だけリトライする
// - ダメージと勝敗は LLM ではなく lib/battle.ts で計算する
// - 環境変数 USE_MOCK=true のときは LLM を呼ばずダミーを返す
// APIキーはサーバー側（このファイル）でだけ使う。ブラウザ側のコードに書かないこと！

import { NextResponse } from "next/server";
import type { Avatar, Battle, PlayerIndex, Turn } from "@/types";
import { calcDamage, decideWinner, opponentOf } from "@/lib/battle";
import { mockTurns, type RawTurn } from "@/lib/mock";
import { ROUNDS, SYSTEM_PROMPT, buildUserPrompt } from "@/lib/prompt";

// Vercel での最大実行時間（秒）。LLM の返答待ちがあるので長めにする
export const maxDuration = 60;

// 使うモデル。環境変数 GEMINI_MODEL で変えられる（例：gemini-3.6-flash）
const DEFAULT_MODEL = "gemini-3.5-flash-lite";

export async function POST(req: Request) {
  // ---- 1. リクエストの中身をチェック ----
  let avatars: [Avatar, Avatar];
  let opening: string;
  try {
    const body = await req.json();
    if (!Array.isArray(body?.avatars) || body.avatars.length !== 2) throw new Error();
    avatars = body.avatars as [Avatar, Avatar];
    opening = typeof body?.opening === "string" ? body.opening.trim() : "";
  } catch {
    return NextResponse.json({ error: "avatars（2体の分身）を送ってください" }, { status: 400 });
  }
  if (opening.length < 1 || opening.length > 60) {
    return NextResponse.json({ error: "最初のつぶやきは1〜60文字で入力してください" }, { status: 400 });
  }

  // ---- 2. 発言と採点を用意（モック or LLM）----
  let rawTurns: RawTurn[];
  try {
    if (process.env.USE_MOCK === "true") {
      await new Promise((r) => setTimeout(r, 800)); // 本物っぽく少し待つ
      rawTurns = mockTurns();
    } else {
      rawTurns = await generateWithRetry(avatars, opening);
    }
    // 1レス目は、ユーザーが打ったつぶやきをそのまま使う（speaker 0 = 自分の分身）
    rawTurns[0] = { ...rawTurns[0], speaker: 0, text: opening };
  } catch (e) {
    console.error("[api/battle]", e);
    return NextResponse.json({ error: "レスバの生成に失敗しました。もう一度試してください。" }, { status: 500 });
  }

  // ---- 3. ダメージと勝敗をコードで計算 ----
  const turns: Turn[] = rawTurns.map((t) => ({
    ...t,
    damage: calcDamage(t.scores, avatars[t.speaker], avatars[opponentOf(t.speaker)]),
  }));
  const battle: Battle = { avatars, turns, winner: decideWinner(turns) };
  return NextResponse.json(battle);
}

/** LLM を呼び、JSONが壊れていたら1回だけやり直す */
async function generateWithRetry(avatars: [Avatar, Avatar], opening: string): Promise<RawTurn[]> {
  try {
    return parseTurns(await callLLM(avatars, opening));
  } catch (e) {
    if (!(e instanceof RetryableError)) throw e; // APIキー間違いなどはやり直しても同じなのでリトライしない
    console.warn("[api/battle] やり直します:", e.message);
    return parseTurns(await callLLM(avatars, opening));
  }
}

/** 1回やり直せば直るかもしれないエラー（JSONが壊れている・安全フィルタで止められた） */
class RetryableError extends Error {}

/** Gemini の返事のうち、使うところだけの形 */
type GeminiResponse = {
  candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
};

/** Gemini API（generateContent）を呼んで、返事のテキストを返す */
async function callLLM(avatars: [Avatar, Avatar], opening: string): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY が設定されていません（.env.local を確認）");
  const model = process.env.GEMINI_MODEL || DEFAULT_MODEL;

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey }, // キーはURLではなくヘッダーで送る
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents: [{ role: "user", parts: [{ text: buildUserPrompt(avatars[0], avatars[1], opening) }] }],
      generationConfig: {
        responseMimeType: "application/json", // JSON で返させる
        maxOutputTokens: 8000, // 20発言ぶんが途中で切れないように多めにとる
      },
      // 口ゲンカの台本なので、嫌がらせ判定を「ひどいものだけ止める」にゆるめる
      safetySettings: [
        { category: "HARM_CATEGORY_HARASSMENT", threshold: "BLOCK_ONLY_HIGH" },
        { category: "HARM_CATEGORY_HATE_SPEECH", threshold: "BLOCK_ONLY_HIGH" },
      ],
    }),
  });

  if (!res.ok) {
    throw new Error(`Gemini API エラー ${res.status}: ${(await res.text()).slice(0, 300)}`);
  }

  const data = (await res.json()) as GeminiResponse;
  if (data.promptFeedback?.blockReason) {
    throw new RetryableError(`安全フィルタで止められました（${data.promptFeedback.blockReason}）`);
  }
  const candidate = data.candidates?.[0];
  const text = candidate?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
  if (!text) throw new RetryableError(`返事が空でした（finishReason: ${candidate?.finishReason}）`);
  return text;
}

/** LLM の返答テキストを RawTurn[] に変換。形がおかしければ RetryableError を投げる */
function parseTurns(text: string): RawTurn[] {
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

  return turns.slice(0, ROUNDS * 2).map((t, i) => {
    if (typeof t?.text !== "string") throw new RetryableError(`turns[${i}].text がありません`);
    return {
      speaker: (i % 2) as PlayerIndex, // 交互に話す前提で、番号はコード側で決める
      text: t.text,
      scores: { logic: score(t.scores?.logic), counter: score(t.scores?.counter), fun: score(t.scores?.fun) },
      comment: typeof t.comment === "string" ? t.comment : "",
    };
  });
}
