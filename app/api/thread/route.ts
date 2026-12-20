// このファイルは何をするか：
// GET /api/thread — 「AIの掲示板」（/thread）の中身を返す。掲示板は、見ている全員で同じものを共有する。
// - データベースに保存してあるスレッド（新しいほうから30個）と、サーバーの時刻を返す
//   （レスがいつ見えるかは、スレッドが立った時刻から画面のほうで計算する。lib/boardRules.ts）
// - 前のスレッドが立ってから1分たっていたら、AI（Claude）に新しいスレッドを1つ作ってもらい、保存する
//   ・返事を返したあとに裏で作るので、見ている人は待たされない
//   ・何人が同時に開いても、AI を呼ぶのは1回だけ（lib/boardStore.ts の目印）。1日に立てる数にも上限がある
//   ・だれも見ていないときは作らない（だれかがこの API を呼んだときだけ動く）
// - スレッドごとに人気度（過疎・ふつう・人気・祭り。lib/boardRules.ts）があり、レスの数と書き込みの速さが変わる
//   ・Claude には、スレッドのタイトルと最初のレス（過疎なら1〜3件、それ以外は最大20件）をまとめて JSON で作らせる
//   ・人気のスレッドは、作ってあるレスを出し切りそうになったら、続きのレスを20件ずつ作って足していく
//   ・JSON がおかしかったら1回だけやり直す。1日に AI を呼ぶ回数にも上限がある（MAX_AI_CALLS_PER_DAY）
//   ・人が集まるスレッドほど、住人どうしのレスバ（言い争い）を入れてもらう確率が上がる（lib/threadRules.ts の pickQuarrel）
// - 会場でレスバが終わったら（再生が終わって少したったら）、そのレスバの「実況スレ」を、ふつうのスレより先に立てる
//   ・実際のつぶやきと発言を AI に渡し、住人に引用・判定・肩入れをさせる。雑談板の盛り上がるスレになる（lib/liveThreadRules.ts）
// - スレッドごとに、今まで遊んだ人の分身（常連。lib/regularRules.ts）を何人か選んで、住人に加える
//   ・遊んだ人が増えるほど、1つのスレッドに来る常連が増え、常連が多いスレッドほど盛り上がりやすい
//   ・名前は「（Discord の名前）の分身」（ゲストは「理屈屋の分身」など）。ログインしている人には、自分の分身の ID を返す（「（あなた）」の印）
// - 止まった古いスレッドを、REVIVE_INTERVAL に1回まで掘り起こす（AI に数件の続きを書いてもらい、一覧の上に戻す）
// - GET /api/thread?archive=ページ … 過去ログ（現行スレより後ろのスレッド）を50個ずつ返す。読むだけで、AI は呼ばない
// - 環境変数 USE_MOCK=true のときは Claude を呼ばず、data/thread.ts のダミーから1つ作る
// - 使うモデルは Claude Haiku 5.5（安くて速い）。環境変数 THREAD_MODEL で変えられる
// APIキー（ANTHROPIC_API_KEY）はサーバー側（このファイル）でだけ使う。ブラウザ側のコードに書かないこと！
// 指示文やチェックのルールは lib/threadRules.ts にある。

import Anthropic from "@anthropic-ai/sdk";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { NextResponse, connection } from "next/server";
import { MOCK_BOARD, type ThreadData, type ThreadPost } from "@/data/thread";
import { getAuthConfig, getSessionUser } from "@/lib/authServer";
import {
  BOARDS,
  POSTS_PER_BATCH,
  boardOf,
  needsMorePosts,
  nextBatchSize,
  popularityOf,
  popularityOfThread,
  pickRevival,
  reviveBatchSize,
  lastAt,
  revealTimes,
  shouldCreateThread,
  targetPostCount,
  type BoardResponse,
  type SharedThread,
} from "@/lib/boardRules";
import {
  appendPosts,
  readArchive,
  readBoard,
  readReviveCandidates,
  readRegularNotes,
  readRegularSources,
  saveGeneratedThread,
  tryStartContinuing,
  tryStartGenerating,
  tryStartReviving,
  tryUseAiCall,
  readLiveBattleIds,
} from "@/lib/boardStore";
import {
  DEFAULT_THREAD_MODEL,
  GUEST_COUNT,
  MORE_POSTS_SCHEMA,
  THREAD_SCHEMA,
  THREAD_SYSTEM_PROMPT,
  buildContinuePrompt,
  buildThreadPrompt,
  parseGeneratedThread,
  parseMorePosts,
  pickQuarrel,
  pickTopic,
  type GeneratedThread,
  type ThreadPlan,
  type ThreadRequest,
  type ThreadResident,
} from "@/lib/threadRules";
import { pickRegulars, pickStarter, regularId } from "@/lib/regularRules";
import { listBattlesSince } from "@/lib/battleStore";
import { LIVE_KIND, LIVE_WINDOW, buildLiveOrder, liveThreadId, liveTitle, pickLiveBattle } from "@/lib/liveThreadRules";
import type { PastBattle } from "@/lib/pastBattles";

/** 決まった住人（どのスレッドにもいる）。このあとに、スレッドごとの常連が続く */
const RESIDENTS: ThreadResident[] = MOCK_BOARD.residents.map(({ name, type }) => ({ name, type }));

// 最大実行時間（秒）。返事のあとに AI の返事を待つので長めにする
export const maxDuration = 60;

export async function GET(req: Request) {
  await connection(); // 毎回その時点の掲示板を返す（作り置きしない）
  const now = Date.now();

  // 過去ログ（?archive=ページ）は、読むだけ
  const archive = new URL(req.url).searchParams.get("archive");
  if (archive !== null) {
    try {
      return NextResponse.json(await readArchive(Number.parseInt(archive, 10) || 1, now));
    } catch (e) {
      console.error("[api/thread] archive", e);
      return NextResponse.json({ error: "過去ログを読み込めませんでした。" }, { status: 500 });
    }
  }

  try {
    const { threads, createdToday, stats } = await readBoard(now);

    // 会場でレスバが終わっていて、まだ実況スレが無ければ、ふつうのスレより先に実況スレを立てる（間隔は待たない）
    // そうでなければ、前のスレッドから時間がたっていて、ほかのだれも作っていないときに、裏で新しいスレッドを作る
    const live = await findLiveBattle(now);
    const newest = threads.length > 0 ? Math.max(...threads.map((t) => t.createdAt)) : null;
    if ((live || shouldCreateThread(newest, createdToday, now)) && (await tryStartGenerating(now)) && (await tryUseAiCall(now))) {
      runInBackground(createThread(threads.map((t) => t.title), live));
    }

    // 伸びているスレッドで、作ってあるレスを出し切りそうなものがあれば、続きを作る（1回に1つまで。いちばん急ぐものから）
    const growing = threads
      .filter((t) => needsMorePosts(t, now))
      .sort((a, b) => revealTimes(a).at(-1)! - revealTimes(b).at(-1)!);
    for (const t of growing) {
      if (!(await tryStartContinuing(t.id, now))) continue; // ほかの人がもう作っている
      if (await tryUseAiCall(now)) runInBackground(continueThread(t));
      break;
    }

    // 止まった古いスレッドを、ときどき掘り起こす（REVIVE_INTERVAL に1回まで）。一覧の上に戻ってくる
    if (await tryStartReviving(now)) {
      const target = pickRevival(await readReviveCandidates(now), now);
      if (target && (await tryStartContinuing(target.id, now)) && (await tryUseAiCall(now))) {
        runInBackground(continueThread(target, { revive: true }));
      }
    }

    const body: BoardResponse = { now, threads, stats, mine: await myRegularId(req) };
    return NextResponse.json(body);
  } catch (e) {
    console.error("[api/thread]", e);
    return NextResponse.json({ error: "掲示板を読み込めませんでした。" }, { status: 500 });
  }
}

/** 見ている人が Discord でログインしていれば、その人の分身の（掲示板での）ID。ログインしていなければ null */
async function myRegularId(req: Request): Promise<string | null> {
  const config = getAuthConfig();
  if (!config) return null;
  try {
    const user = await getSessionUser(req, config);
    return user ? regularId(user.id) : null;
  } catch {
    return null;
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

/** 実況スレにするレスバ（再生が終わって、まだ実況スレが無いもの）。読めなければ null（ふつうのスレを立てる） */
async function findLiveBattle(now: number): Promise<PastBattle | null> {
  try {
    const since = now - LIVE_WINDOW;
    return pickLiveBattle(await listBattlesSince(since), await readLiveBattleIds(since), now);
  } catch (e) {
    console.error("[api/thread] 実況スレにするレスバを読めませんでした:", e);
    return null;
  }
}

/**
 * AI（またはダミー）に新しいスレッドを作ってもらい、保存する。失敗しても、しばらくしたらまた試す。
 * live があれば、そのレスバの実況スレにする（雑談板の盛り上がるスレ。lib/liveThreadRules.ts）
 */
async function createThread(existingTitles: string[], live: PastBattle | null = null): Promise<void> {
  try {
    // 今まで遊んだ人の分身から、このスレッドに来る常連を選ぶ（読めなくても、決まった住人だけで立てる）
    const regulars = pickRegulars(await readRegularSources().catch(() => []));
    const residents = [...RESIDENTS, ...regulars.map((r) => ({ name: r.resident.name, type: r.resident.type, note: r.note }))];
    const request: ThreadRequest = { residents, existingTitles };
    // スレ主を先に決める（常連がいれば、だいたい6割は常連がスレ主）
    const starter = pickStarter(RESIDENTS.length, regulars.length);
    // 先に id を決めると、人気度（過疎〜祭り）・最終的なレスの数・板が決まる（常連が多いほど盛り上がりやすい）。
    // スレの型とお題のヒントはランダムに選ぶ（似たようなスレばかりにならないように）
    const id = live ? liveThreadId(live.id, regulars.length) : crypto.randomUUID();
    const count = Math.min(targetPostCount(id, regulars.length), POSTS_PER_BATCH);
    const mood = popularityOf(id, regulars.length);
    const topic = pickTopic();
    const plan: ThreadPlan = {
      count,
      mood,
      board: BOARDS[boardOf(id)],
      starter,
      ...(live ? { kind: LIVE_KIND } : topic),
      // 人が集まるスレほど、住人どうしのレスバ（言い争い）が起きやすい
      quarrel: pickQuarrel(mood, count, live ? LIVE_KIND : topic.kind),
    };
    const generated =
      process.env.USE_MOCK === "true"
        ? await mockThread(request, plan)
        : await generateWithRetry(() => callClaude(request, plan, live ? buildLiveOrder(live) : ""));
    // 実況スレは、タイトルを「【実況】」で始まる形にそろえる（ダミーのときも）
    if (live) generated.title = liveTitle(process.env.USE_MOCK === "true" ? "" : generated.title, live);
    // AI が決めたスレ主が違っていても、決めたスレ主にそろえる（1件目もスレ主が書いたことにする）
    const posts = generated.posts.map((p, k) => (k === 0 ? { ...p, author: starter } : p));
    const thread: ThreadData = { id, ...generated, createdBy: starter, posts, regulars: regulars.map((r) => r.resident) };
    await saveGeneratedThread(thread, regulars.map((r) => r.note));
  } catch (e) {
    console.error("[api/thread] スレッドを立てられませんでした:", e);
  }
}

/**
 * スレッドの続きのレスを作ってもらい、うしろに足す。失敗しても、しばらくしたらまた試す。
 * revive が true なら掘り起こし（止まっていたスレッドに、数件だけ書き込みを付ける）
 */
async function continueThread(thread: SharedThread, options: { revive?: boolean } = {}): Promise<void> {
  try {
    const count = options.revive ? reviveBatchSize(thread) : nextBatchSize(thread);
    const mood = popularityOfThread(thread);
    const residents = await residentsForPrompt(thread);
    const idleMinutes = options.revive ? (Date.now() - lastAt(thread)) / 60_000 : undefined;
    const more =
      process.env.USE_MOCK === "true"
        ? await mockMorePosts(residents, count)
        : await generateWithRetry(() => callClaudeForMore(thread, residents, count, mood, idleMinutes, pickQuarrel(mood, count)));
    await appendPosts(thread, more);
  } catch (e) {
    console.error("[api/thread] スレッドの続きを作れませんでした:", e);
  }
}

/** AI に見せる、このスレッドの住人（決まった住人と、このスレッドに来た常連。常連には人柄を付ける） */
async function residentsForPrompt(thread: SharedThread): Promise<ThreadResident[]> {
  const regulars = thread.regulars ?? [];
  if (regulars.length === 0) return RESIDENTS;
  const notes = await readRegularNotes(thread.id).catch(() => [] as string[]);
  return [...RESIDENTS, ...regulars.map((r, i) => ({ name: r.name, type: r.type, note: notes[i] || "この掲示板で遊んだ人の分身" }))];
}

/** ダミー：data/thread.ts の ideas から、まだ立っていないものを1つ返す（レスの数は注文に合わせる） */
async function mockThread(req: ThreadRequest, plan: ThreadPlan): Promise<GeneratedThread> {
  await new Promise((r) => setTimeout(r, 800)); // 本物っぽく少し待つ
  const unused = MOCK_BOARD.ideas.filter((t) => !req.existingTitles.includes(t.title));
  const pool = unused.length > 0 ? unused : MOCK_BOARD.ideas;
  const idea = pool[Math.floor(Math.random() * pool.length)];
  // 住人の数がダミーより少ないときも番号がはみ出さないように、住人の数で割った余りにする
  const n = req.residents.length;
  const posts = idea.posts.map((p) => ({ ...p, author: p.author % n }));
  return {
    title: idea.title,
    createdBy: idea.createdBy % n,
    posts: [...posts, ...mockLines(req.residents, plan.count - posts.length)].slice(0, plan.count),
  };
}

/** ダミー：続きのレス */
async function mockMorePosts(residents: ThreadResident[], count: number): Promise<ThreadPost[]> {
  await new Promise((r) => setTimeout(r, 800));
  return mockLines(residents, count);
}

/** ダミー：通りすがりや住人（常連もふくむ）の、短い相づちのレスを count 件 */
function mockLines(residents: ThreadResident[], count: number): ThreadPost[] {
  const lines = ["それな", "わかるｗ", "これはある", "草", "ワイもや", "いやそれは違うやろ", "なんの話してんだっけ", "伸びてて草", "このスレ好き"];
  const authors = residents.length + GUEST_COUNT;
  return Array.from({ length: Math.max(0, count) }, () => ({
    author: Math.floor(Math.random() * authors),
    text: lines[Math.floor(Math.random() * lines.length)],
  }));
}

/** Claude を呼び、返事がおかしかったら1回だけやり直す */
async function generateWithRetry<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (e) {
    // 認証エラーや使いすぎ（API のエラー）はやり直しても同じなので、そのまま失敗にする
    if (e instanceof Anthropic.APIError) throw e;
    console.warn("[api/thread] やり直します:", e);
    return await call();
  }
}

/** Claude に JSON で返してもらい、パースして返す */
async function askClaude(content: string, schema: Record<string, unknown>): Promise<unknown> {
  const client = new Anthropic(); // APIキーは環境変数 ANTHROPIC_API_KEY から自動で読む
  const response = await client.messages.create({
    model: process.env.THREAD_MODEL || DEFAULT_THREAD_MODEL,
    max_tokens: 6000, // レスを20件まとめて書いても途中で切れない長さ
    system: THREAD_SYSTEM_PROMPT,
    messages: [{ role: "user", content }],
    output_config: {
      effort: "low", // 雑談を書くだけなので、考える量は少なくてよい（安く・速くなる）
      format: { type: "json_schema", schema }, // 決まった形の JSON で返してもらう
    },
  });

  if (response.stop_reason === "refusal") throw new Error("AI が生成を断りました");
  if (response.stop_reason === "max_tokens") throw new Error("返事が長すぎて途中で切れました");

  const text = response.content.find((b): b is Anthropic.TextBlock => b.type === "text")?.text;
  if (!text) throw new Error("返事に文章がありません");
  return JSON.parse(text);
}

async function callClaude(req: ThreadRequest, plan: ThreadPlan, extra = ""): Promise<GeneratedThread> {
  const raw = await askClaude(buildThreadPrompt(req, plan) + extra, THREAD_SCHEMA);
  // 過疎スレは1件だけでもよい。多すぎたら注文の数までにする
  return parseGeneratedThread(raw, req.residents.length, { minPosts: Math.min(plan.count, 3), maxPosts: plan.count, guests: true });
}

async function callClaudeForMore(
  thread: SharedThread,
  residents: ThreadResident[],
  count: number,
  mood: ThreadPlan["mood"],
  idleMinutes?: number,
  quarrel = false,
): Promise<ThreadPost[]> {
  const prompt = buildContinuePrompt(
    residents, thread.title, thread.posts, count, mood, BOARDS[boardOf(thread.id)].label, idleMinutes, quarrel,
  );
  const raw = await askClaude(prompt, MORE_POSTS_SCHEMA);
  return parseMorePosts(raw, residents.length, thread.posts.length + 1, count);
}
