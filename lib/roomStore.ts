// このファイルは何をするか：
// 「部屋」をデータベースに保存したり、読み出したりする。サーバー側（app/api/）からだけ使う。
// データベースは Cloudflare の D1。`npm run dev` のときは、PC の中に自動でお試し用のデータベースができる。
//
// 表（テーブル）は3つ：
//   rooms        … 部屋。部屋コードと状態（waiting / started）
//   participants … 参加者。どの部屋に、どの分身で参加したか（Discord でログインした人は、その ID・名前・アイコンも）
//   entries      … 入口を通って、診断を始めた人（待機画面に「診断中」と出すため）
//   profiles     … Discord でログインした人の、性格を推測する材料（読み書きは lib/profileStore.ts）
// ※ 前に使っていた settings の表と、rooms の invite_url の列がデータベースに残っているが、いまは使っていない

import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { Avatar } from "@/types";
import {
  MAX_PLAYERS,
  MIN_PLAYERS_TO_START,
  generateRoomCode,
  type Participant,
  type Room,
  type RoomStatus,
  type RoomUser,
} from "@/lib/roomRules";

// ---- D1（データベース）の型。使う機能だけを書いている ----
export type D1Statement = {
  bind(...values: unknown[]): D1Statement;
  run(): Promise<{ meta: { changes: number } }>;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<{ results: T[] }>;
};
export type D1 = {
  prepare(sql: string): D1Statement;
  batch(statements: D1Statement[]): Promise<unknown>;
};

// 表がまだなければ作る。サーバーが起動してから最初の1回だけ実行する
let schemaReady = false;

/** データベースを使えるようにして返す（表がなければ作る）。lib/profileStore.ts からも使う */
export async function getDb(): Promise<D1> {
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
      db.prepare(
        `CREATE TABLE IF NOT EXISTS entries (
          room_code TEXT NOT NULL,
          discord_id TEXT NOT NULL,
          user TEXT NOT NULL,
          entered_at INTEGER NOT NULL,
          PRIMARY KEY (room_code, discord_id)
        )`,
      ),
      db.prepare(
        `CREATE TABLE IF NOT EXISTS profiles (
          discord_id TEXT PRIMARY KEY,
          hints TEXT NOT NULL,
          updated_at INTEGER NOT NULL
        )`,
      ),
    ]);

    // あとから足した列。前に作った表には無いので、無いときだけ足す
    //   discord_id … Discord のユーザーID（同じ人が2回参加しないようにするため）
    //   user       … 画面に出す Discord の情報（名前とアイコンの URL）
    const { results: columns } = await db.prepare(`SELECT name FROM pragma_table_info('participants')`).all<{ name: string }>();
    const has = (name: string) => columns.some((column) => column.name === name);
    if (!has("discord_id")) await db.prepare(`ALTER TABLE participants ADD COLUMN discord_id TEXT`).run();
    if (!has("user")) await db.prepare(`ALTER TABLE participants ADD COLUMN user TEXT`).run();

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
      return { code, status: "waiting", maxPlayers: MAX_PLAYERS, participants: [], diagnosing: [] };
    }
  }
  throw new Error("部屋コードを作れませんでした");
}

/** 部屋を読み出す。なければ null */
export async function getRoom(code: string): Promise<Room | null> {
  const db = await getDb();
  const room = await db
    .prepare(`SELECT code, status FROM rooms WHERE code = ?`)
    .bind(code)
    .first<{ code: string; status: RoomStatus }>();
  if (!room) return null;

  const { results } = await db
    .prepare(`SELECT id, avatar, joined_at, user FROM participants WHERE room_code = ? ORDER BY joined_at, rowid`)
    .bind(code)
    .all<{ id: string; avatar: string; joined_at: number; user: string | null }>();

  const participants: Participant[] = results.map((row) => ({
    id: row.id,
    avatar: JSON.parse(row.avatar) as Avatar,
    joinedAt: row.joined_at,
    user: row.user ? (JSON.parse(row.user) as RoomUser) : null,
  }));

  // 診断している途中の人：入口を通ったが、まだ結果を送っていない人。
  // 途中でやめた人がずっと残らないように、入口を通ってから時間がたった人は出さない
  const { results: entries } = await db
    .prepare(
      `SELECT user FROM entries
       WHERE room_code = ? AND entered_at > ?
         AND discord_id NOT IN (SELECT discord_id FROM participants WHERE room_code = ? AND discord_id IS NOT NULL)
       ORDER BY entered_at`,
    )
    .bind(code, Date.now() - DIAGNOSING_MAX_AGE_MS, code)
    .all<{ user: string }>();
  const diagnosing = entries.map((row) => JSON.parse(row.user) as RoomUser);

  return { code: room.code, status: room.status, maxPlayers: MAX_PLAYERS, participants, diagnosing };
}

/** 「診断中」として出しておく時間（30分）。診断は3分ほどなので、これを超えたら途中でやめたとみなす */
const DIAGNOSING_MAX_AGE_MS = 30 * 60 * 1000;

/**
 * 「この人が診断を始めた」と部屋に覚えさせる（待機画面に「診断中」と出る）。
 * 部屋がない・もう始まっているときは、何もしない。同じ人が何度呼んでも、1人ぶんのまま。
 */
export async function enterRoom(code: string, user: JoinUser): Promise<void> {
  const db = await getDb();
  await db
    .prepare(
      `INSERT OR REPLACE INTO entries (room_code, discord_id, user, entered_at)
       SELECT ?, ?, ?, ?
       WHERE EXISTS (SELECT 1 FROM rooms WHERE code = ? AND status = 'waiting')`,
    )
    .bind(code, user.id, JSON.stringify({ name: user.name, iconUrl: user.iconUrl } satisfies RoomUser), Date.now(), code)
    .run();
}

/** いま受付中の、いちばん新しい部屋のコード。なければ null（Discord の、いつでも使えるボタンが押されたときの行き先） */
export async function findLatestWaitingRoomCode(): Promise<string | null> {
  const db = await getDb();
  const room = await db
    .prepare(`SELECT code FROM rooms WHERE status = 'waiting' ORDER BY created_at DESC, rowid DESC LIMIT 1`)
    .first<{ code: string }>();
  return room?.code ?? null;
}

/** 参加できなかった理由。not_found = 部屋がない、started = もう始まっている、full = 満員 */
export type JoinFailure = "not_found" | "started" | "full";

/** Discord でログインして参加する人の情報 */
export type JoinUser = RoomUser & { id: string };

/**
 * 部屋に参加する（分身を部屋に送る）。
 * user を渡すと、Discord の情報も一緒に保存する。同じ人がもう参加していたら、新しくは追加せず、前の番号を返す。
 */
export async function joinRoom(
  code: string,
  avatar: Avatar,
  user: JoinUser | null = null,
): Promise<{ ok: true; participantId: string } | { ok: false; reason: JoinFailure }> {
  const db = await getDb();
  const participantId = crypto.randomUUID();
  const discordId = user?.id ?? null;
  const userJson = user ? JSON.stringify({ name: user.name, iconUrl: user.iconUrl } satisfies RoomUser) : null;

  // 「部屋が待機中」で「まだ満員でない」（Discord の人は「まだ参加していない」も）ときだけ追加する。
  // 1つの命令にまとめているので、同時に何人来ても上限を超えない
  const result = await db
    .prepare(
      `INSERT INTO participants (id, room_code, avatar, joined_at, discord_id, user)
       SELECT ?, ?, ?, ?, ?, ?
       WHERE EXISTS (SELECT 1 FROM rooms WHERE code = ? AND status = 'waiting')
         AND (SELECT COUNT(*) FROM participants WHERE room_code = ?) < ?
         AND NOT EXISTS (SELECT 1 FROM participants WHERE room_code = ? AND discord_id IS NOT NULL AND discord_id = ?)`,
    )
    .bind(participantId, code, JSON.stringify(avatar), Date.now(), discordId, userJson, code, code, MAX_PLAYERS, code, discordId)
    .run();
  if (result.meta.changes === 1) return { ok: true, participantId };

  // 追加できなかったので、理由を調べる
  if (discordId) {
    const existing = await db
      .prepare(`SELECT id FROM participants WHERE room_code = ? AND discord_id = ?`)
      .bind(code, discordId)
      .first<{ id: string }>();
    if (existing) return { ok: true, participantId: existing.id }; // もう参加している（2回押した・読み込み直した など）
  }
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
