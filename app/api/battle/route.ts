// このファイルは何をするか：
// POST /api/battle — 2体の分身を受け取り、レスバ（3往復）と審判の採点を作って返す。
// - LLM（Claude）を1回呼んで、発言と採点をまとめてJSONで生成させる
// - JSONが壊れていたら1回だけリトライする
// - ダメージと勝敗は LLM ではなく lib/battle.ts で計算する
// - 環境変数 USE_MOCK=true のときは LLM を呼ばずダミーを返す
// APIキーはサーバー側（このファイル）でだけ使う。ブラウザ側のコードに書かないこと！

import Anthropic from "@anthropic-ai/sdk";
import { NextResponse } from "next/server";
import type { Avatar, Battle, PlayerIndex, Turn } from "@/types";
import { calcDamage, decideWinner, opponentOf } from "@/lib/battle";
import { mockTurns, type RawTurn } from "@/lib/mock";
import { ROUNDS, SYSTEM_PROMPT, buildUserPrompt, pickTopic } from "@/lib/prompt";

// Vercel での最大実行時間（秒）。LLM の返答待ちがあるので長めにする
export const maxDuration = 60;

const MODEL = "claude-opus-5-5";

export async function POST(req: Request) {
  // ---- 1. リクエストの中身をチェック ----
  let avatars: [Avatar, Avatar];
  try {
    const body = await req.json();
    if (!Array.isArray(body?.avatars) || body.avatars.length !== 2) throw new Error();
    avatars = body.avatars as [Avatar, Avatar];
  } catch {
    return NextResponse.json({ error: "avatars（2体の分身）を送ってください" }, { status: 400 });
  }

  // ---- 2. 発言と採点を用意（モック or LLM）----
  let rawTurns: RawTurn[];
  try {
    if (process.env.USE_MOCK === "true") {
      await new Promise((r) => setTimeout(r, 800)); // 本物っぽく少し待つ
      rawTurns = mockTurns();
    } else {
      rawTurns = await generateWithRetry(avatars);
    }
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
async function generateWithRetry(avatars: [Avatar, Avatar]): Promise<RawTurn[]> {
  const topic = pickTopic();
  try {
    return parseTurns(await callLLM(avatars, topic));
  } catch (e) {
    if (!(e instanceof InvalidJsonError)) throw e; // 通信エラーなどはリトライしない（SDKが自動で再試行済み）
    console.warn("[api/battle] JSONが壊れていたのでリトライします:", e.message);
    return parseTurns(await callLLM(avatars, topic));
  }
}

async function callLLM(avatars: [Avatar, Avatar], topic: string): Promise<string> {
  // APIキーは環境変数 ANTHROPIC_API_KEY から自動で読まれる
  const client = new Anthropic();
  const response = await client.beta.messages.create({
    model: MODEL,
    max_tokens: 4000,
    output_config: { effort: "low" }, // 速さ優先（待ち時間を短くする）
    // 安全フィルタで断られたとき、サーバー側で別モデルに自動で切り替える
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system: SYSTEM_PROMPT,
    messages: [{ role: "user", content: buildUserPrompt(avatars[0], avatars[1], topic) }],
  });

  if (response.stop_reason === "refusal") {
    throw new Error("LLMに生成を断られました");
  }
  return response.content
    .map((block) => (block.type === "text" ? block.text : ""))
    .join("");
}

class InvalidJsonError extends Error {}

/** LLM の返答テキストを RawTurn[] に変換。形がおかしければ InvalidJsonError を投げる */
function parseTurns(text: string): RawTurn[] {
  // 前後に余計な文字があっても { ... } の部分だけ取り出す
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end === -1) throw new InvalidJsonError("JSONが見つかりません");

  let data: unknown;
  try {
    data = JSON.parse(text.slice(start, end + 1));
  } catch {
    throw new InvalidJsonError("JSON.parse に失敗");
  }

  const turns = (data as { turns?: unknown })?.turns;
  if (!Array.isArray(turns) || turns.length < ROUNDS * 2) {
    throw new InvalidJsonError("turns の数が足りません");
  }

  const score = (v: unknown) => Math.min(10, Math.max(0, Math.round(Number(v) || 0)));

  return turns.slice(0, ROUNDS * 2).map((t, i) => {
    if (typeof t?.text !== "string") throw new InvalidJsonError(`turns[${i}].text がありません`);
    return {
      speaker: (i % 2) as PlayerIndex, // 交互に話す前提で、番号はコード側で決める
      text: t.text,
      scores: { logic: score(t.scores?.logic), counter: score(t.scores?.counter), fun: score(t.scores?.fun) },
      comment: typeof t.comment === "string" ? t.comment : "",
    };
  });
}
