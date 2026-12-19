// このファイルは何をするか：
// 「部屋」をデータベースに保存したり、読み出したりする。サーバー側（app/api/）からだけ使う。
// データベースは Cloudflare の D1。`npm run dev` のときは、PC の中に自動でお試し用のデータベースができる。
//
// 表（テーブル）は2つ：
//   rooms        … 部屋。部屋コードと状態（waiting / started）
//   participants … 参加者。どの部屋に、どの分身で参加したか

import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { Avatar } from "@/types";
import { MAX_PLAYERS, MIN_PLAYERS_TO_START, generateRoomCode, type Participant, type Room, type RoomStatus } from "@/lib/roomRules";

// ---- D1（データベース）の型。使う機能だけを書いている ----
type D1Statement = {
  bind(...values: unknown[]): D1Statement;
  run(): Promise<{ meta: { changes: number } }>;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<{ results: T[] }>;
};
type D1 = {
  prepare(sql: string): D1Statement;
  batch(statements: D1Statement[]): Promise<unknown>;
};

// 表がまだなければ作る。サーバーが起動してから最初の1回だけ実行する
let schemaReady = false;

async function getDb(): Promise<D1> {
  const env = getCloudflareContext().env as unknown as { DB?: D1 };
  if (!env.DB) throw new Error("データベース（DB）が設定されていません。wrangler.jsonc の d1_databases を確認してください");
  const db = env.DB;

  if (!schemaReady) {
    await db.batch([
      db.prepare(
        `CREATE TABLE IF NOT EXISTS rooms (
          code TEXT PRIMARY KEY,
          status TEXT NOT NULL DEFAULT 'waiting',
          created_at INTEGER NOT NULL
        )`,
      ),
      db.prepare(
        `CREATE TABLE IF NOT EXISTS participants (
          id TEXT PRIMARY KEY,
          room_code TEXT NOT NULL,
          avatar TEXT NOT NULL,
          joined_at INTEGER NOT NULL
        )`,
      ),
      db.prepare(`CREATE INDEX IF NOT EXISTS participants_room ON participants (room_code, joined_at)`),
    ]);
    schemaReady = true;
  }
  return db;
}

/** 新しい部屋を作る */
export async function createRoom(): Promise<Room> {
  const db = await getDb();
  // 部屋コードがたまたま重なったら、作り直す（5回まで）
  for (let i = 0; i < 5; i++) {
    const code = generateRoomCode();
    const result = await db
      .prepare(`INSERT OR IGNORE INTO rooms (code, status, created_at) VALUES (?, 'waiting', ?)`)
      .bind(code, Date.now())
      .run();
    if (result.meta.changes === 1) {
      return { code, status: "waiting", maxPlayers: MAX_PLAYERS, participants: [] };
    }
  }
  throw new Error("部屋コードを作れませんでした");
}

/** 部屋を読み出す。なければ null */
export async function getRoom(code: string): Promise<Room | null> {
  const db = await getDb();
  const room = await db.prepare(`SELECT code, status FROM rooms WHERE code = ?`).bind(code).first<{ code: string; status: RoomStatus }>();
  if (!room) return null;

  const { results } = await db
    .prepare(`SELECT id, avatar, joined_at FROM participants WHERE room_code = ? ORDER BY joined_at, rowid`)
    .bind(code)
    .all<{ id: string; avatar: string; joined_at: number }>();

  const participants: Participant[] = results.map((row) => ({
    id: row.id,
    avatar: JSON.parse(row.avatar) as Avatar,
    joinedAt: row.joined_at,
  }));
  return { code: room.code, status: room.status, maxPlayers: MAX_PLAYERS, participants };
}

/** 参加できなかった理由。not_found = 部屋がない、started = もう始まっている、full = 満員 */
export type JoinFailure = "not_found" | "started" | "full";

/** 部屋に参加する（分身を部屋に送る） */
export async function joinRoom(
  code: string,
  avatar: Avatar,
): Promise<{ ok: true; participantId: string } | { ok: false; reason: JoinFailure }> {
  const db = await getDb();
  const participantId = crypto.randomUUID();

  // 「部屋が待機中」で「まだ満員でない」ときだけ追加する。
  // 1つの命令にまとめているので、同時に何人来ても上限を超えない
  const result = await db
    .prepare(
      `INSERT INTO participants (id, room_code, avatar, joined_at)
       SELECT ?, ?, ?, ?
       WHERE EXISTS (SELECT 1 FROM rooms WHERE code = ? AND status = 'waiting')
         AND (SELECT COUNT(*) FROM participants WHERE room_code = ?) < ?`,
    )
    .bind(participantId, code, JSON.stringify(avatar), Date.now(), code, code, MAX_PLAYERS)
    .run();
  if (result.meta.changes === 1) return { ok: true, participantId };

  // 追加できなかったので、理由を調べる
  const room = await getRoom(code);
  if (!room) return { ok: false, reason: "not_found" };
  if (room.status !== "waiting") return { ok: false, reason: "started" };
  return { ok: false, reason: "full" };
}

/** 始められなかった理由。not_found = 部屋がない、not_enough = 人数が足りない */
export type StartFailure = "not_found" | "not_enough";

/** バトルを始める（部屋の状態を started にする）。もう始まっていたら、そのまま部屋を返す */
export async function startRoom(code: string): Promise<{ ok: true; room: Room } | { ok: false; reason: StartFailure }> {
  const db = await getDb();
  await db
    .prepare(
      `UPDATE rooms SET status = 'started'
       WHERE code = ? AND status = 'waiting'
         AND (SELECT COUNT(*) FROM participants WHERE room_code = ?) >= ?`,
    )
    .bind(code, code, MIN_PLAYERS_TO_START)
    .run();

  const room = await getRoom(code);
  if (!room) return { ok: false, reason: "not_found" };
  if (room.status !== "started") return { ok: false, reason: "not_enough" };
  return { ok: true, room };
}
