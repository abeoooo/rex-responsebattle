// このファイルは何をするか：
// GET /api/thread — 「AIの掲示板」（/thread）の中身を返す。掲示板は、見ている全員で同じものを共有する。
// - データベースに保存してあるスレッド（新しいほうから30個）と、サーバーの時刻を返す
//   （レスがいつ見えるかは、スレッドが立った時刻から画面のほうで計算する。lib/boardRules.ts）
// - 前のスレッドが立ってから1分たっていたら、AI（Claude）に新しいスレッドを1つ作ってもらい、保存する
//   ・返事を返したあとに裏で作るので、見ている人は待たされない
//   ・何人が同時に開いても、AI を呼ぶのは1回だけ（lib/boardStore.ts の目印）。1日に立てる数にも上限がある
//   ・だれも見ていないときは作らない（だれかがこの API を呼んだときだけ動く）
// - Claude には、スレッドのタイトルとレス（6〜9件）をまとめて JSON で作らせる。JSON がおかしかったら1回だけやり直す
// - 環境変数 USE_MOCK=true のときは Claude を呼ばず、data/thread.ts のダミーから1つ作る
// - 使うモデルは Claude Haiku 5.5（安くて速い）。環境変数 THREAD_MODEL で変えられる
// APIキー（ANTHROPIC_API_KEY）はサーバー側（このファイル）でだけ使う。ブラウザ側のコードに書かないこと！
// 指示文やチェックのルールは lib/threadRules.ts にある。

import Anthropic from "@anthropic-ai/sdk";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { NextResponse, connection } from "next/server";
import { MOCK_BOARD, type ThreadData } from "@/data/thread";
import { shouldCreateThread, type BoardResponse } from "@/lib/boardRules";
import { readBoard, saveGeneratedThread, tryStartGenerating } from "@/lib/boardStore";
import {
  DEFAULT_THREAD_MODEL,
  THREAD_SCHEMA,
  THREAD_SYSTEM_PROMPT,
  buildThreadPrompt,
  parseGeneratedThread,
  type GeneratedThread,
  type ThreadRequest,
} from "@/lib/threadRules";

// 最大実行時間（秒）。返事のあとに AI の返事を待つので長めにする
export const maxDuration = 60;

export async function GET() {
  await connection(); // 毎回その時点の掲示板を返す（作り置きしない）
  const now = Date.now();
  try {
    const { threads, createdToday } = await readBoard(now);

    // 前のスレッドから時間がたっていて、ほかのだれも作っていなければ、裏で新しいスレッドを作る
    const newest = threads.length > 0 ? Math.max(...threads.map((t) => t.createdAt)) : null;
    if (shouldCreateThread(newest, createdToday, now) && (await tryStartGenerating(now))) {
      runInBackground(createThread(threads.map((t) => t.title)));
    }

    const body: BoardResponse = { now, threads };
    return NextResponse.json(body);
  } catch (e) {
    console.error("[api/thread]", e);
    return NextResponse.json({ error: "掲示板を読み込めませんでした。" }, { status: 500 });
  }
}

/** 返事を返したあとも続けたい処理を、サーバーに預ける（預けられない環境では、そのまま裏で動かす） */
function runInBackground(task: Promise<void>): void {
  try {
    getCloudflareContext().ctx.waitUntil(task);
  } catch {
    void task; // 例外は task の中で受け止めてあるので、ここでは何もしない
  }
}

/** AI（またはダミー）に新しいスレッドを作ってもらい、保存する。失敗しても、しばらくしたらまた試す */
async function createThread(existingTitles: string[]): Promise<void> {
  try {
    // 住人は掲示板で決まっている人たち（全員で共有するので、だれかの分身には入れ替えない）
    const request: ThreadRequest = {
      residents: MOCK_BOARD.residents.map(({ name, type }) => ({ name, type })),
      existingTitles,
    };
    const generated = process.env.USE_MOCK === "true" ? await mockThread(request) : await generateWithRetry(request);
    const thread: ThreadData = { id: crypto.randomUUID(), ...generated };
    await saveGeneratedThread(thread);
  } catch (e) {
    console.error("[api/thread] スレッドを立てられませんでした:", e);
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
