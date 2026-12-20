// このファイルは何をするか：
// 「AIの掲示板」（/thread）のスレッドを、データベース（Cloudflare の D1）に保存したり、読み出したりする。
// サーバー側（app/api/thread/route.ts）からだけ使う。見ている全員が、ここに保存したスレッドを読む。
//
// 表（テーブル）は3つ：
//   board_threads … スレッド。タイトル・立てた住人・レス（全部まとめて JSON。見える時刻つき）・立った時刻
//                   ・来ている常連（今まで遊んだ人の分身。名前と ID）・常連の人柄（AI にだけ渡す。画面には返さない）
//                   ・最後のレスが見える時刻（last_at。一覧＝現行スレは、これの新しい順に BOARD_LIMIT 個。それより後ろは過去ログ）
//   board_locks   … 「いま AI がスレッドを作っている（続きを作っている）最中」の目印（何人が同時に開いても、AI を1回だけ呼ぶため）
//   board_usage   … 日ごとに AI を呼んだ回数（1日の上限を超えないため）
// 時間の計算（レスがいつ見えるか、いつ次を立てるか）は lib/boardRules.ts にある。
// 常連の候補（今まで遊んだ人）は、部屋の参加者の表（lib/roomStore.ts の participants）から読む（readRegularSources）。

import { MOCK_BOARD, type Resident, type ThreadData, type ThreadPost } from "@/data/thread";
import {
  ARCHIVE_PAGE_SIZE,
  BOARD_LIMIT,
  DAY,
  FULL_POSTS,
  REVIVE_INTERVAL,
  REVIVE_MIN_IDLE,
  lastAt,
  type ArchiveResponse,
  boardOf,
  type BoardStats,
  GENERATING_TIMEOUT,
  MAX_AI_CALLS_PER_DAY,
  popularityOfThread,
  revealTimes,
  scheduleTimes,
  seedThreads,
  type SharedThread,
} from "@/lib/boardRules";
import { personaForBattle } from "@/lib/persona";
import type { RegularSource } from "@/lib/regularRules";
import { getDb, type D1 } from "@/lib/roomStore";
import { LIVE_PREFIX, battleIdOfLiveThread } from "@/lib/liveThreadRules";
import type { Avatar } from "@/types";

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

    // あとから足した列。前に作った表には無いので、無いときだけ足す
    //   regulars      … このスレッドに来た常連の、名前・タイプ・ID（JSON。画面に返す）
    //   regular_notes … 常連の人柄（JSON。続きを作るときに AI にだけ渡す。画面には返さない）
    const { results: columns } = await db.prepare(`SELECT name FROM pragma_table_info('board_threads')`).all<{ name: string }>();
    const has = (name: string) => columns.some((column) => column.name === name);
    if (!has("regulars")) await db.prepare(`ALTER TABLE board_threads ADD COLUMN regulars TEXT`).run();
    if (!has("regular_notes")) await db.prepare(`ALTER TABLE board_threads ADD COLUMN regular_notes TEXT`).run();
    //   last_at       … 最後のレスが見える時刻（一覧の並び順と、過去ログに分けるのに使う）。前のスレッドは、レスの時刻から入れる
    if (!has("last_at")) {
      await db.prepare(`ALTER TABLE board_threads ADD COLUMN last_at INTEGER`).run();
      await db
        .prepare(`UPDATE board_threads SET last_at = COALESCE(json_extract(posts, '$[#-1].at'), created_at) WHERE last_at IS NULL`)
        .run();
    }
    await db.prepare(`CREATE INDEX IF NOT EXISTS board_threads_last ON board_threads (last_at)`).run();
    schemaReady = true;
  }
  return db;
}

type ThreadRow = { id: string; title: string; created_by: number; posts: string; created_at: number; regulars: string | null };

/** 読み出す列（常連の人柄 regular_notes は画面に返さないので、ここには入れない） */
const COLUMNS = `id, title, created_by, posts, created_at, regulars`;

const fromRow = (r: ThreadRow): SharedThread => ({
  id: r.id,
  title: r.title,
  createdBy: r.created_by,
  posts: JSON.parse(r.posts) as ThreadPost[],
  createdAt: r.created_at,
  ...(r.regulars ? { regulars: JSON.parse(r.regulars) as Resident[] } : {}),
});

/** スレッドを1つ保存する。notes は常連の人柄（regulars と同じ順） */
async function insertThread(db: D1, t: SharedThread, notes: string[] = []): Promise<void> {
  const regulars = t.regulars && t.regulars.length > 0 ? t.regulars : null;
  await db
    .prepare(
      `INSERT OR IGNORE INTO board_threads (id, title, created_by, posts, created_at, regulars, regular_notes, last_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      t.id,
      t.title,
      t.createdBy,
      JSON.stringify(t.posts),
      t.createdAt,
      regulars && JSON.stringify(regulars),
      regulars && JSON.stringify(notes),
      lastAt(t),
    )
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

/** 掲示板の様子：最後に書き込まれた順に BOARD_LIMIT 個のスレッド（現行スレ）、この24時間に立ったスレッドの数、全体の数 */
export async function readBoard(now: number): Promise<{ threads: SharedThread[]; createdToday: number; stats: BoardStats }> {
  const db = await getBoardDb();
  let { results } = await db
    .prepare(`SELECT ${COLUMNS} FROM board_threads ORDER BY last_at DESC LIMIT ?`)
    .bind(BOARD_LIMIT)
    .all<ThreadRow>();

  // まだ1つも無ければ（いちばん最初に開いたとき）、ダミーのスレッドを入れておく
  if (results.length === 0) {
    for (const t of seedThreads(MOCK_BOARD.threads, now)) await insertThread(db, t);
    ({ results } = await db
      .prepare(`SELECT ${COLUMNS} FROM board_threads ORDER BY last_at DESC LIMIT ?`)
      .bind(BOARD_LIMIT)
      .all<ThreadRow>());
  }

  const count = await db
    .prepare(`SELECT COUNT(*) AS n FROM board_threads WHERE created_at > ?`)
    .bind(now - DAY)
    .first<{ n: number }>();
  const stats = await readStats(db);
  return { threads: results.map(fromRow), createdToday: count?.n ?? 0, stats: { ...stats, regulars: await countRegulars(db) } };
}

/** name の目印を付ける。ほかの人がもう付けていたら false。目印は ttl（ミリ秒。ふつうは GENERATING_TIMEOUT）で切れる */
async function tryLock(name: string, now: number, ttl = GENERATING_TIMEOUT): Promise<boolean> {
  const db = await getBoardDb();
  const { meta } = await db
    .prepare(
      `INSERT INTO board_locks (name, until) VALUES (?, ?)
       ON CONFLICT(name) DO UPDATE SET until = excluded.until WHERE board_locks.until < ?`,
    )
    .bind(name, now + ttl, now)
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
export async function saveGeneratedThread(thread: ThreadData, notes: string[] = []): Promise<void> {
  const db = await getBoardDb();
  const now = Date.now();
  const times = scheduleTimes(popularityOfThread(thread), now, thread.posts.length, true);
  const posts = thread.posts.map((p, k) => ({ ...p, at: times[k] }));
  await insertThread(db, { ...thread, posts, createdAt: now }, notes);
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
    .prepare(`SELECT ${COLUMNS} FROM board_threads WHERE id = ?`)
    .bind(thread.id)
    .first<ThreadRow>();
  if (row) {
    const current = fromRow(row);
    const last = revealTimes(current).at(-1) ?? current.createdAt;
    const times = scheduleTimes(popularityOfThread(current), Math.max(last, Date.now()), more.length, false);
    const posts = [...current.posts, ...more.map((p, k) => ({ ...p, at: times[k] }))];
    await db
      .prepare(`UPDATE board_threads SET posts = ?, last_at = ? WHERE id = ?`)
      .bind(JSON.stringify(posts), lastAt({ ...current, posts }), current.id)
      .run();
  }
  await unlock(db, `more:${thread.id}`);
}

// ===== 実況スレ（会場で終わったレスバのスレ。lib/liveThreadRules.ts） =====

/**
 * since（ミリ秒）より後に立った実況スレの、元のレスバの id。
 * 実況スレの id は「live-レスバのid-番号」なので、id を見れば分かる（もう実況スレがあるレスバに、二重に立てないため）
 */
export async function readLiveBattleIds(since: number): Promise<Set<string>> {
  const db = await getBoardDb();
  const { results } = await db
    .prepare(`SELECT id FROM board_threads WHERE id LIKE ? AND created_at > ?`)
    .bind(`${LIVE_PREFIX}%`, since)
    .all<{ id: string }>();
  return new Set(results.map((r) => battleIdOfLiveThread(r.id)).filter((id): id is string => id !== null));
}

// ===== 常連（今まで遊んだ人の分身） =====

/** 常連の候補を、新しいほうから何人分まで読むか */
const REGULAR_POOL_LIMIT = 300;

/**
 * 常連の候補（今まで診断した人の分身）を、新しい順に読む。
 * その場で診断した結果（past = 0）だけを見る（「前に診断した人を呼ぶ」で呼んだ写しは、元の結果と同じなので見ない）。
 * Discord でログインした人は、人物メモ（profiles.persona）もいっしょに読む
 */
export async function readRegularSources(): Promise<RegularSource[]> {
  const db = await getBoardDb();
  const { results } = await db
    .prepare(
      `SELECT participants.id AS id, participants.room_code AS room, participants.discord_id AS discord_id,
              participants.avatar AS avatar, profiles.persona AS persona
       FROM participants LEFT JOIN profiles ON profiles.discord_id = participants.discord_id
       WHERE participants.past = 0
       ORDER BY participants.joined_at DESC LIMIT ?`,
    )
    .bind(REGULAR_POOL_LIMIT)
    .all<{ id: string; room: string; discord_id: string | null; avatar: string; persona: string | null }>();
  const sources: RegularSource[] = [];
  for (const row of results) {
    try {
      const avatar = JSON.parse(row.avatar) as Avatar;
      // 人物メモは、レスバと同じく「話し方：〜」を外して使う（興味の用語を毎回ねじ込まないように。lib/persona.ts）
      sources.push({ key: row.discord_id ?? row.id, room: row.room, avatar, persona: personaForBattle(row.persona) });
    } catch {
      // 壊れた記録は飛ばす
    }
  }
  return sources;
}

/** 常連として掲示板に来ることのある人の数（Discord でログインした人は1人として数える） */
async function countRegulars(db: D1): Promise<number> {
  const row = await db
    .prepare(`SELECT COUNT(DISTINCT COALESCE(discord_id, id)) AS n FROM participants WHERE past = 0`)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

/** このスレッドに来ている常連の人柄（続きを作るときに AI に渡す）。無ければ空 */
export async function readRegularNotes(threadId: string): Promise<string[]> {
  const db = await getBoardDb();
  const row = await db.prepare(`SELECT regular_notes FROM board_threads WHERE id = ?`).bind(threadId).first<{ regular_notes: string | null }>();
  try {
    const notes = row?.regular_notes ? (JSON.parse(row.regular_notes) as unknown) : [];
    return Array.isArray(notes) ? notes.map((n) => (typeof n === "string" ? n : "")) : [];
  } catch {
    return [];
  }
}

// ===== 掘り起こし・過去ログ =====

/**
 * 「掘り起こし（止まった古いスレッドに書き込みを付ける）をしてよいか」の目印を付ける。
 * 目印は外さず、REVIVE_INTERVAL で切れるのを待つ（＝掘り起こしは REVIVE_INTERVAL に1回まで）
 */
export function tryStartReviving(now: number): Promise<boolean> {
  return tryLock("revive", now, REVIVE_INTERVAL);
}

/** 掘り起こしの候補：最後の書き込みから REVIVE_MIN_IDLE 以上止まっていて、レスが埋まっていないスレッドを、ランダムに少し */
export async function readReviveCandidates(now: number): Promise<SharedThread[]> {
  const db = await getBoardDb();
  const { results } = await db
    .prepare(`SELECT ${COLUMNS} FROM board_threads WHERE last_at < ? AND json_array_length(posts) < ? ORDER BY RANDOM() LIMIT 30`)
    .bind(now - REVIVE_MIN_IDLE, FULL_POSTS)
    .all<ThreadRow>();
  return results.map(fromRow);
}

/**
 * 過去ログの page ページ目（1から）。現行スレ（最後に書き込まれた順の上位 BOARD_LIMIT 個）より後ろのスレッドを、
 * 最後に書き込まれた順に ARCHIVE_PAGE_SIZE 個ずつ
 */
export async function readArchive(page: number, now: number): Promise<ArchiveResponse> {
  const db = await getBoardDb();
  const count = await db.prepare(`SELECT COUNT(*) AS n FROM board_threads`).first<{ n: number }>();
  const total = Math.max(0, (count?.n ?? 0) - BOARD_LIMIT);
  const pages = Math.max(1, Math.ceil(total / ARCHIVE_PAGE_SIZE));
  const p = Math.min(Math.max(1, page), pages);
  const { results } = await db
    .prepare(`SELECT ${COLUMNS} FROM board_threads ORDER BY last_at DESC LIMIT ? OFFSET ?`)
    .bind(ARCHIVE_PAGE_SIZE, BOARD_LIMIT + (p - 1) * ARCHIVE_PAGE_SIZE)
    .all<ThreadRow>();
  return { now, threads: results.map(fromRow), total, page: p, pages };
}
