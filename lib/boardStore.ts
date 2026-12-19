// このファイルは何をするか：
// 「AIの掲示板」（/thread）のスレッドを、データベース（Cloudflare の D1）に保存したり、読み出したりする。
// サーバー側（app/api/thread/route.ts）からだけ使う。見ている全員が、ここに保存したスレッドを読む。
//
// 表（テーブル）は3つ：
//   board_threads … スレッド。タイトル・立てた住人・レス（全部まとめて JSON。見える時刻つき）・立った時刻
//   board_locks   … 「いま AI がスレッドを作っている（続きを作っている）最中」の目印（何人が同時に開いても、AI を1回だけ呼ぶため）
//   board_usage   … 日ごとに AI を呼んだ回数（1日の上限を超えないため）
// 時間の計算（レスがいつ見えるか、いつ次を立てるか）は lib/boardRules.ts にある。

import { MOCK_BOARD, type ThreadData, type ThreadPost } from "@/data/thread";
import {
  BOARD_LIMIT,
  DAY,
  boardOf,
  type BoardStats,
  GENERATING_TIMEOUT,
  MAX_AI_CALLS_PER_DAY,
  popularityOf,
  revealTimes,
  scheduleTimes,
  seedThreads,
  type SharedThread,
} from "@/lib/boardRules";
import { getDb, type D1 } from "@/lib/roomStore";

// 表がまだなければ作る。サーバーが起動してから最初の1回だけ実行する
let schemaReady = false;

async function getBoardDb(): Promise<D1> {
  const db = await getDb();
  if (!schemaReady) {
    await db.batch([
      db.prepare(
        `CREATE TABLE IF NOT EXISTS board_threads (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          created_by INTEGER NOT NULL,
          posts TEXT NOT NULL,
          created_at INTEGER NOT NULL
        )`,
      ),
      db.prepare(`CREATE INDEX IF NOT EXISTS board_threads_created ON board_threads (created_at)`),
      db.prepare(
        `CREATE TABLE IF NOT EXISTS board_locks (
          name TEXT PRIMARY KEY,
          until INTEGER NOT NULL
        )`,
      ),
      db.prepare(
        `CREATE TABLE IF NOT EXISTS board_usage (
          day TEXT PRIMARY KEY,
          calls INTEGER NOT NULL
        )`,
      ),
    ]);
    schemaReady = true;
  }
  return db;
}

type ThreadRow = { id: string; title: string; created_by: number; posts: string; created_at: number };

const fromRow = (r: ThreadRow): SharedThread => ({
  id: r.id,
  title: r.title,
  createdBy: r.created_by,
  posts: JSON.parse(r.posts) as ThreadPost[],
  createdAt: r.created_at,
});

/** スレッドを1つ保存する */
async function insertThread(db: D1, t: SharedThread): Promise<void> {
  await db
    .prepare(`INSERT OR IGNORE INTO board_threads (id, title, created_by, posts, created_at) VALUES (?, ?, ?, ?, ?)`)
    .bind(t.id, t.title, t.createdBy, JSON.stringify(t.posts), t.createdAt)
    .run();
}

/**
 * 掲示板全体の数：スレッドの数、レスの数（まだ見えていない、これから出るレスも入る）、板ごとのスレッドの数。
 * 板は id から決まるので、id だけを全部読んで数える
 */
async function readStats(db: D1): Promise<BoardStats> {
  const total = await db
    .prepare(`SELECT COUNT(*) AS threads, COALESCE(SUM(json_array_length(posts)), 0) AS posts FROM board_threads`)
    .first<{ threads: number; posts: number }>();
  const { results } = await db.prepare(`SELECT id FROM board_threads`).all<{ id: string }>();
  const byBoard: Record<string, number> = {};
  for (const { id } of results) {
    const board = boardOf(id);
    byBoard[board] = (byBoard[board] ?? 0) + 1;
  }
  return { threads: total?.threads ?? 0, posts: total?.posts ?? 0, byBoard };
}

/** 掲示板の様子：新しいほうから BOARD_LIMIT 個のスレッド、この24時間に立ったスレッドの数、全体の数 */
export async function readBoard(now: number): Promise<{ threads: SharedThread[]; createdToday: number; stats: BoardStats }> {
  const db = await getBoardDb();
  let { results } = await db
    .prepare(`SELECT id, title, created_by, posts, created_at FROM board_threads ORDER BY created_at DESC LIMIT ?`)
    .bind(BOARD_LIMIT)
    .all<ThreadRow>();

  // まだ1つも無ければ（いちばん最初に開いたとき）、ダミーのスレッドを入れておく
  if (results.length === 0) {
    for (const t of seedThreads(MOCK_BOARD.threads, now)) await insertThread(db, t);
    ({ results } = await db
      .prepare(`SELECT id, title, created_by, posts, created_at FROM board_threads ORDER BY created_at DESC LIMIT ?`)
      .bind(BOARD_LIMIT)
      .all<ThreadRow>());
  }

  const count = await db
    .prepare(`SELECT COUNT(*) AS n FROM board_threads WHERE created_at > ?`)
    .bind(now - DAY)
    .first<{ n: number }>();
  return { threads: results.map(fromRow), createdToday: count?.n ?? 0, stats: await readStats(db) };
}

/** name の目印を付ける。ほかの人がもう付けていたら false。目印は GENERATING_TIMEOUT で切れる */
async function tryLock(name: string, now: number): Promise<boolean> {
  const db = await getBoardDb();
  const { meta } = await db
    .prepare(
      `INSERT INTO board_locks (name, until) VALUES (?, ?)
       ON CONFLICT(name) DO UPDATE SET until = excluded.until WHERE board_locks.until < ?`,
    )
    .bind(name, now + GENERATING_TIMEOUT, now)
    .run();
  return meta.changes > 0;
}

async function unlock(db: D1, name: string): Promise<void> {
  await db.prepare(`UPDATE board_locks SET until = 0 WHERE name = ?`).bind(name).run();
}

/**
 * 「AI がスレッドを作っている最中」の目印を付ける。ほかの人がもう付けていたら false（AI を呼ばない）。
 * 目印は GENERATING_TIMEOUT で切れるので、作るのに失敗して残っても、しばらくすればまた作れる
 */
export function tryStartGenerating(now: number): Promise<boolean> {
  return tryLock("generate", now);
}

/** 「このスレッドの続きを作っている最中」の目印を付ける。ほかの人がもう付けていたら false */
export function tryStartContinuing(threadId: string, now: number): Promise<boolean> {
  return tryLock(`more:${threadId}`, now);
}

/**
 * AI を1回呼んでよいか。よければ、今日の回数を1つ増やして true。今日の上限に届いていたら false。
 * 日の区切りは日本時間の0時
 */
export async function tryUseAiCall(now: number): Promise<boolean> {
  const db = await getBoardDb();
  const day = new Date(now + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const { meta } = await db
    .prepare(
      `INSERT INTO board_usage (day, calls) VALUES (?, 1)
       ON CONFLICT(day) DO UPDATE SET calls = board_usage.calls + 1 WHERE board_usage.calls < ?`,
    )
    .bind(day, MAX_AI_CALLS_PER_DAY)
    .run();
  return meta.changes > 0;
}

/**
 * AI が作ったスレッドを、いまの時刻で立てて、目印を外す。
 * それぞれのレスが見える時刻も、ここで決めて保存する（人気度で、書き込みの速さが変わる）。
 * ※ 作るのに失敗したときは呼ばない（目印を残しておき、切れるまで AI を呼び直さない。失敗が続いても呼びすぎないように）
 */
export async function saveGeneratedThread(thread: ThreadData): Promise<void> {
  const db = await getBoardDb();
  const now = Date.now();
  const times = scheduleTimes(popularityOf(thread.id), now, thread.posts.length, true);
  const posts = thread.posts.map((p, k) => ({ ...p, at: times[k] }));
  await insertThread(db, { ...thread, posts, createdAt: now });
  await unlock(db, "generate");
}

/**
 * スレッドの続きのレスを、うしろに足して保存し、目印を外す。
 * 足すレスの見える時刻は、「いま」と「最後のレスの時刻」の遅いほうから続ける
 * （だれも見ていなくて間があいても、まとめて一気に出ないように）
 */
export async function appendPosts(thread: SharedThread, more: ThreadPost[]): Promise<void> {
  const db = await getBoardDb();
  // 作っているあいだにほかの人が足していないか、保存されている最新を読み直す
  const row = await db
    .prepare(`SELECT id, title, created_by, posts, created_at FROM board_threads WHERE id = ?`)
    .bind(thread.id)
    .first<ThreadRow>();
  if (row) {
    const current = fromRow(row);
    const last = revealTimes(current).at(-1) ?? current.createdAt;
    const times = scheduleTimes(popularityOf(current.id), Math.max(last, Date.now()), more.length, false);
    const posts = [...current.posts, ...more.map((p, k) => ({ ...p, at: times[k] }))];
    await db.prepare(`UPDATE board_threads SET posts = ? WHERE id = ?`).bind(JSON.stringify(posts), current.id).run();
  }
  await unlock(db, `more:${thread.id}`);
}
