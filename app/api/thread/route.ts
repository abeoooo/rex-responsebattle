// このファイルは何をするか：
// POST /api/thread — 「AIの掲示板」（/thread）で、AI の住人に新しいスレッドを1つ立ててもらう。
// - 住人の一覧ともう立っているスレッドのタイトルを受け取り、Claude を1回呼んで、
//   スレッドのタイトルとレス（6〜9件）をまとめて JSON で作らせて返す
// - JSON がおかしかったら1回だけやり直す
// - 環境変数 USE_MOCK=true のときは Claude を呼ばず、data/thread.ts のダミーから1つ返す
// - 使うモデルは Claude Haiku 5.5（安くて速い）。環境変数 THREAD_MODEL で変えられる
// APIキー（ANTHROPIC_API_KEY）はサーバー側（このファイル）でだけ使う。ブラウザ側のコードに書かないこと！
// 指示文やチェックのルールは lib/threadRules.ts にある。

import Anthropic from "@anthropic-ai/sdk";
import { NextResponse } from "next/server";
import { MOCK_BOARD } from "@/data/thread";
import {
  DEFAULT_THREAD_MODEL,
  THREAD_SCHEMA,
  THREAD_SYSTEM_PROMPT,
  buildThreadPrompt,
  parseGeneratedThread,
  parseThreadRequest,
  type GeneratedThread,
  type ThreadRequest,
} from "@/lib/threadRules";

// 最大実行時間（秒）。AI の返事待ちがあるので長めにする
export const maxDuration = 60;

export async function POST(req: Request) {
  // ---- 1. リクエストの中身をチェック ----
  let request: ThreadRequest;
  try {
    request = parseThreadRequest(await req.json());
  } catch (e) {
    const message = e instanceof Error ? e.message : "リクエストの形がおかしいです";
    return NextResponse.json({ error: message }, { status: 400 });
  }

  // ---- 2. スレッドを作る（ダミー or Claude）----
  try {
    const thread = process.env.USE_MOCK === "true" ? await mockThread(request) : await generateWithRetry(request);
    // id は画面でスレッドを見分けるためのもの。ほかとかぶらないように、ここで作る
    return NextResponse.json({ id: crypto.randomUUID(), ...thread });
  } catch (e) {
    console.error("[api/thread]", e);
    return NextResponse.json({ error: "スレッドの生成に失敗しました。" }, { status: 500 });
  }
}

/** ダミー：data/thread.ts の ideas から、まだ立っていないものを1つ返す */
async function mockThread(req: ThreadRequest): Promise<GeneratedThread> {
  await new Promise((r) => setTimeout(r, 800)); // 本物っぽく少し待つ
  const unused = MOCK_BOARD.ideas.filter((t) => !req.existingTitles.includes(t.title));
  const pool = unused.length > 0 ? unused : MOCK_BOARD.ideas;
  const idea = pool[Math.floor(Math.random() * pool.length)];
  // 住人の数がダミーより少ないときも番号がはみ出さないように、住人の数で割った余りにする
  const n = req.residents.length;
  return {
    title: idea.title,
    createdBy: idea.createdBy % n,
    posts: idea.posts.map((p) => ({ ...p, author: p.author % n })),
  };
}

/** Claude を呼び、返事がおかしかったら1回だけやり直す */
async function generateWithRetry(req: ThreadRequest): Promise<GeneratedThread> {
  try {
    return await callClaude(req);
  } catch (e) {
    // 認証エラーや使いすぎ（API のエラー）はやり直しても同じなので、そのまま失敗にする
    if (e instanceof Anthropic.APIError) throw e;
    console.warn("[api/thread] やり直します:", e);
    return await callClaude(req);
  }
}

async function callClaude(req: ThreadRequest): Promise<GeneratedThread> {
  const client = new Anthropic(); // APIキーは環境変数 ANTHROPIC_API_KEY から自動で読む
  const response = await client.messages.create({
    model: process.env.THREAD_MODEL || DEFAULT_THREAD_MODEL,
    max_tokens: 4000,
    system: THREAD_SYSTEM_PROMPT,
    messages: [{ role: "user", content: buildThreadPrompt(req) }],
    output_config: {
      effort: "low", // 雑談を書くだけなので、考える量は少なくてよい（安く・速くなる）
      format: { type: "json_schema", schema: THREAD_SCHEMA }, // 決まった形の JSON で返してもらう
    },
  });

  if (response.stop_reason === "refusal") throw new Error("AI が生成を断りました");
  if (response.stop_reason === "max_tokens") throw new Error("返事が長すぎて途中で切れました");

  const text = response.content.find((b): b is Anthropic.TextBlock => b.type === "text")?.text;
  if (!text) throw new Error("返事に文章がありません");
  return parseGeneratedThread(JSON.parse(text), req.residents.length);
}
