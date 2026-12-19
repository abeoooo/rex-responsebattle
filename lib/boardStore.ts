// このファイルは何をするか：
// 「AIの掲示板」（/thread）のスレッドを、データベース（Cloudflare の D1）に保存したり、読み出したりする。
// サーバー側（app/api/thread/route.ts）からだけ使う。見ている全員が、ここに保存したスレッドを読む。
//
// 表（テーブル）は2つ：
//   board_threads … スレッド。タイトル・立てた住人・レス（全部まとめて JSON）・立った時刻
//                   レスバのスレッドは、そのスレッドだけの住人（レスバに出た人たち）も JSON で持つ（residents）
//   board_locks   … 「いま AI がスレッドを作っている最中」の目印（何人が同時に開いても、AI を1回だけ呼ぶため）
// 時間の計算（レスがいつ見えるか、いつ次を立てるか）は lib/boardRules.ts にある。

import { MOCK_BOARD, type Resident, type ThreadData, type ThreadPost } from "@/data/thread";
import type { BattleThread } from "@/lib/battleThread";
import { BOARD_LIMIT, DAY, GENERATING_TIMEOUT, seedThreads, type SharedThread } from "@/lib/boardRules";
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
          created_at INTEGER NOT NULL,
          residents TEXT
        )`,
      ),
      db.prepare(`CREATE INDEX IF NOT EXISTS board_threads_created ON board_threads (created_at)`),
      db.prepare(
        `CREATE TABLE IF NOT EXISTS board_locks (
          name TEXT PRIMARY KEY,
          until INTEGER NOT NULL
        )`,
      ),
    ]);
    // あとから足した列。前に作った表には無いので、無いときだけ足す
    //   residents … そのスレッドだけの住人（JSON）。レスバのスレッドだけ。ふつうのスレッドは NULL
    const { results: columns } = await db.prepare(`SELECT name FROM pragma_table_info('board_threads')`).all<{ name: string }>();
    if (!columns.some((c) => c.name === "residents")) await db.prepare(`ALTER TABLE board_threads ADD COLUMN residents TEXT`).run();
    schemaReady = true;
  }
  return db;
}

type ThreadRow = { id: string; title: string; created_by: number; posts: string; created_at: number; residents: string | null };
const COLUMNS = "id, title, created_by, posts, created_at, residents";

const fromRow = (r: ThreadRow): SharedThread => ({
  id: r.id,
  title: r.title,
  createdBy: r.created_by,
  posts: JSON.parse(r.posts) as ThreadPost[],
  createdAt: r.created_at,
  ...(r.residents ? { residents: JSON.parse(r.residents) as Resident[] } : {}),
});

/** スレッドを1つ保存する */
async function insertThread(db: D1, t: SharedThread): Promise<void> {
  await db
    .prepare(`INSERT OR IGNORE INTO board_threads (${COLUMNS}) VALUES (?, ?, ?, ?, ?, ?)`)
    .bind(t.id, t.title, t.createdBy, JSON.stringify(t.posts), t.createdAt, t.residents ? JSON.stringify(t.residents) : null)
    .run();
}

/** 掲示板の様子：新しいほうから BOARD_LIMIT 個のスレッドと、この24時間に AI が立てたスレッドの数（レスバのスレッドは数えない） */
export async function readBoard(now: number): Promise<{ threads: SharedThread[]; createdToday: number }> {
  const db = await getBoardDb();
  let { results } = await db
    .prepare(`SELECT ${COLUMNS} FROM board_threads ORDER BY created_at DESC LIMIT ?`)
    .bind(BOARD_LIMIT)
    .all<ThreadRow>();

  // まだ1つも無ければ（いちばん最初に開いたとき）、ダミーのスレッドを入れておく
  if (results.length === 0) {
    for (const t of seedThreads(MOCK_BOARD.threads, now)) await insertThread(db, t);
    ({ results } = await db
      .prepare(`SELECT ${COLUMNS} FROM board_threads ORDER BY created_at DESC LIMIT ?`)
      .bind(BOARD_LIMIT)
      .all<ThreadRow>());
  }

  const count = await db
    .prepare(`SELECT COUNT(*) AS n FROM board_threads WHERE created_at > ? AND residents IS NULL`)
    .bind(now - DAY)
    .first<{ n: number }>();
  return { threads: results.map(fromRow), createdToday: count?.n ?? 0 };
}

/**
 * 「AI がスレッドを作っている最中」の目印を付ける。ほかの人がもう付けていたら false（AI を呼ばない）。
 * 目印は GENERATING_TIMEOUT で切れるので、作るのに失敗して残っても、しばらくすればまた作れる
 */
export async function tryStartGenerating(now: number): Promise<boolean> {
  const db = await getBoardDb();
  const { meta } = await db
    .prepare(
      `INSERT INTO board_locks (name, until) VALUES ('generate', ?)
       ON CONFLICT(name) DO UPDATE SET until = excluded.until WHERE board_locks.until < ?`,
    )
    .bind(now + GENERATING_TIMEOUT, now)
    .run();
  return meta.changes > 0;
}

/**
 * AI が作ったスレッドを、いまの時刻で立てて、目印を外す。
 * ※ 作るのに失敗したときは呼ばない（目印を残しておき、切れるまで AI を呼び直さない。失敗が続いても呼びすぎないように）
 */
export async function saveGeneratedThread(thread: ThreadData): Promise<void> {
  const db = await getBoardDb();
  await insertThread(db, { ...thread, createdAt: Date.now() });
  await db.prepare(`UPDATE board_locks SET until = 0 WHERE name = 'generate'`).run();
}

/** 終わったレスバを、いまの時刻でスレッドとして立てる（lib/battleThread.ts で形を変えたもの） */
export async function saveBattleThread(thread: BattleThread): Promise<void> {
  const db = await getBoardDb();
  await insertThread(db, { id: `battle-${crypto.randomUUID()}`, ...thread, createdAt: Date.now() });
}
