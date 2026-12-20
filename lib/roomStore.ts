// このファイルは何をするか：
// 「部屋」をデータベースに保存したり、読み出したりする。サーバー側（app/api/）からだけ使う。
// データベースは Cloudflare の D1。`npm run dev` のときは、PC の中に自動でお試し用のデータベースができる。
//
// 表（テーブル）：
//   rooms        … 部屋。部屋コードと状態（waiting / started）
//   participants … 参加者。どの部屋に、どの分身で参加したか（Discord でログインした人は、その ID・名前・アイコンも）
//                  待機画面から呼んだ「前に診断した人」も、ここに入る（past = 1。前の結果の写し）
//   entries      … 入口を通って、診断を始めた人（待機画面に「診断中」と出すため）
//   profiles     … Discord でログインした人の、性格を推測する材料と、人物メモ（読み書きは lib/profileStore.ts）
//   room_battles … PC が作ったレスバと、PC がスレッドを開いた時刻（スマホにも同じタイミングで見せるため。lib/sharedBattle.ts）
//                  投票を PC が締め切った時刻（vote_closed_at）も、ここに入れる
//   rooms.pending … レスバができる前の「出る人」と「最初のつぶやき」（スマホが、AI が作っている間も PC と同じ画面にいるため）
//   room_votes   … レスバのあとの投票。どの部屋で、どの端末が、誰に入れたか（1つの端末につき1票。入れ直すと上書き。lib/vote.ts）
// ※ 前に使っていた settings の表と、rooms の invite_url の列がデータベースに残っているが、いまは使っていない

import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { Avatar } from "@/types";
import type { PendingBattle, SharedBattle } from "@/lib/sharedBattle";
import { countVotes, isVoteClosed, voteDeadline } from "@/lib/vote";
import {
  MAX_PLAYERS,
  MIN_PLAYERS_TO_START,
  generateRoomCode,
  listPastPeople,
  type Participant,
  type PastPerson,
  type PastRecord,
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
      db.prepare(
        `CREATE TABLE IF NOT EXISTS room_battles (
          room_code TEXT PRIMARY KEY,
          data TEXT NOT NULL,
          saved_at INTEGER NOT NULL,
          thread_at INTEGER
        )`,
      ),
      db.prepare(
        `CREATE TABLE IF NOT EXISTS room_votes (
          room_code TEXT NOT NULL,
          voter_id TEXT NOT NULL,
          choice INTEGER NOT NULL,
          voted_at INTEGER NOT NULL,
          PRIMARY KEY (room_code, voter_id)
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
    //   past       … 1 なら、待機画面から呼んだ「前に診断した人」（前の結果の写し）。その場で診断した人は 0
    if (!has("past")) await db.prepare(`ALTER TABLE participants ADD COLUMN past INTEGER NOT NULL DEFAULT 0`).run();

    // rooms の表に、あとから足した列
    //   pending … レスバができる前に PC が送る「出る人」と「最初のつぶやき」（JSON。lib/sharedBattle.ts の PendingBattle）
    const { results: roomColumns } = await db.prepare(`SELECT name FROM pragma_table_info('rooms')`).all<{ name: string }>();
    if (!roomColumns.some((column) => column.name === "pending")) await db.prepare(`ALTER TABLE rooms ADD COLUMN pending TEXT`).run();

    // profiles の表に、あとから足した列
    //   persona    … 人物メモ（その人らしさを AI がまとめた短い文章。lib/persona.ts）
    //   persona_at … 人物メモを作った時刻（ミリ秒）
    const { results: profileColumns } = await db.prepare(`SELECT name FROM pragma_table_info('profiles')`).all<{ name: string }>();
    const profileHas = (name: string) => profileColumns.some((column) => column.name === name);
    if (!profileHas("persona")) await db.prepare(`ALTER TABLE profiles ADD COLUMN persona TEXT`).run();
    if (!profileHas("persona_at")) await db.prepare(`ALTER TABLE profiles ADD COLUMN persona_at INTEGER`).run();

    // room_battles の表に、あとから足した列
    //   thread_at … PC がスレッドを開いた時刻（サーバーの時計）。スマホはここから発言を出す
    const { results: battleColumns } = await db.prepare(`SELECT name FROM pragma_table_info('room_battles')`).all<{ name: string }>();
    if (!battleColumns.some((column) => column.name === "thread_at")) await db.prepare(`ALTER TABLE room_battles ADD COLUMN thread_at INTEGER`).run();
    //   vote_closed_at … PC が「今すぐ結果発表」で投票を締め切った時刻（締め切っていなければ null）
    if (!battleColumns.some((column) => column.name === "vote_closed_at")) await db.prepare(`ALTER TABLE room_battles ADD COLUMN vote_closed_at INTEGER`).run();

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
    .prepare(`SELECT id, avatar, joined_at, user, past FROM participants WHERE room_code = ? ORDER BY joined_at, rowid`)
    .bind(code)
    .all<{ id: string; avatar: string; joined_at: number; user: string | null; past: number }>();

  const participants: Participant[] = results.map((row) => ({
    id: row.id,
    avatar: JSON.parse(row.avatar) as Avatar,
    joinedAt: row.joined_at,
    user: row.user ? (JSON.parse(row.user) as RoomUser) : null,
    past: row.past === 1,
  }));

  // 診断している途中の人：入口を通ったが、まだ結果を送っていない人。
  // 途中でやめた人がずっと残らないように、入口を通ってから時間がたった人は出さない。
  // 「前に診断した人」として呼ばれている人が、いま診断をやり直しているときは、診断中として出す（past = 0 だけを見る）
  const { results: entries } = await db
    .prepare(
      `SELECT user FROM entries
       WHERE room_code = ? AND entered_at > ?
         AND discord_id NOT IN (SELECT discord_id FROM participants WHERE room_code = ? AND discord_id IS NOT NULL AND past = 0)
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

  // この人が「前に診断した人」として呼ばれていたら、その写しを外す（いま診断した、新しい結果に入れ替える）
  if (discordId) {
    await db
      .prepare(
        `DELETE FROM participants
         WHERE room_code = ? AND discord_id = ? AND past = 1
           AND EXISTS (SELECT 1 FROM rooms WHERE code = ? AND status = 'waiting')`,
      )
      .bind(code, discordId, code)
      .run();
  }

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

// ===== 前に診断した人を呼ぶ =====

/** この部屋に呼べる「前に診断した人」の一覧（新しい順）。Discord でログインして診断した人だけが対象 */
export async function getPastPeople(code: string): Promise<PastPerson[]> {
  const db = await getDb();
  // その場で診断した結果（past = 0）だけを見る。呼んだときの写し（past = 1）は、元の結果と同じなので見ない
  const { results } = await db
    .prepare(
      `SELECT id, discord_id, avatar, user, joined_at FROM participants
       WHERE discord_id IS NOT NULL AND user IS NOT NULL AND past = 0 AND room_code != ?
       ORDER BY joined_at DESC LIMIT 1000`,
    )
    .bind(code)
    .all<{ id: string; discord_id: string; avatar: string; user: string; joined_at: number }>();
  const records: PastRecord[] = results.map((row) => ({
    id: row.id,
    discordId: row.discord_id,
    avatar: JSON.parse(row.avatar) as Avatar,
    user: JSON.parse(row.user) as RoomUser,
    joinedAt: row.joined_at,
  }));

  const { results: inRoom } = await db
    .prepare(`SELECT discord_id FROM participants WHERE room_code = ? AND discord_id IS NOT NULL`)
    .bind(code)
    .all<{ discord_id: string }>();
  return listPastPeople(
    records,
    inRoom.map((row) => row.discord_id),
  );
}

/** 呼べなかった理由。no_person = その人の記録がない、already = もうこの部屋にいる */
export type CallFailure = JoinFailure | "no_person" | "already";

/**
 * 前に診断した人を、この部屋に呼ぶ（前の結果を写して、参加者として追加する）。
 * sourceId は、一覧（getPastPeople）でもらった、その人の前の参加の番号。
 */
export async function callPastPerson(
  code: string,
  sourceId: string,
): Promise<{ ok: true; participantId: string } | { ok: false; reason: CallFailure }> {
  const db = await getDb();
  const participantId = crypto.randomUUID();

  // 「部屋が待機中」「まだ満員でない」「その人がまだこの部屋にいない」ときだけ追加する（joinRoom と同じ考え方）
  const result = await db
    .prepare(
      `INSERT INTO participants (id, room_code, avatar, joined_at, discord_id, user, past)
       SELECT ?, ?, src.avatar, ?, src.discord_id, src.user, 1
       FROM participants AS src
       WHERE src.id = ? AND src.discord_id IS NOT NULL AND src.user IS NOT NULL AND src.past = 0
         AND EXISTS (SELECT 1 FROM rooms WHERE code = ? AND status = 'waiting')
         AND (SELECT COUNT(*) FROM participants WHERE room_code = ?) < ?
         AND NOT EXISTS (SELECT 1 FROM participants WHERE room_code = ? AND discord_id = src.discord_id)`,
    )
    .bind(participantId, code, Date.now(), sourceId, code, code, MAX_PLAYERS, code)
    .run();
  if (result.meta.changes === 1) return { ok: true, participantId };

  // 追加できなかったので、理由を調べる
  const room = await getRoom(code);
  if (!room) return { ok: false, reason: "not_found" };
  if (room.status !== "waiting") return { ok: false, reason: "started" };
  const source = await db
    .prepare(`SELECT discord_id FROM participants WHERE id = ? AND discord_id IS NOT NULL AND user IS NOT NULL AND past = 0`)
    .bind(sourceId)
    .first<{ discord_id: string }>();
  if (!source) return { ok: false, reason: "no_person" };
  const already = await db
    .prepare(`SELECT 1 AS found FROM participants WHERE room_code = ? AND discord_id = ?`)
    .bind(code, source.discord_id)
    .first<{ found: number }>();
  if (already) return { ok: false, reason: "already" };
  return { ok: false, reason: "full" };
}

/**
 * 呼んだ「前に診断した人」を、部屋から外す。その場で診断した人は外せない（past = 1 の人だけ）。
 * 外せたら true。部屋が始まっている・その人がいないときは false。
 */
export async function removePastPerson(code: string, participantId: string): Promise<boolean> {
  const db = await getDb();
  const result = await db
    .prepare(
      `DELETE FROM participants
       WHERE id = ? AND room_code = ? AND past = 1
         AND EXISTS (SELECT 1 FROM rooms WHERE code = ? AND status = 'waiting')`,
    )
    .bind(participantId, code, code)
    .run();
  return result.meta.changes === 1;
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

/**
 * PC が作ったレスバを、部屋に保存する（スマホにも同じレスバを見せるため）。
 * 始まった部屋にだけ保存できる。作り直したときは、新しいほうで上書きする（前のレスバへの票も消す）。保存できたら true
 */
export async function saveRoomBattle(code: string, shared: SharedBattle): Promise<boolean> {
  const db = await getDb();
  const result = await db
    .prepare(
      `INSERT OR REPLACE INTO room_battles (room_code, data, saved_at)
       SELECT ?, ?, ? WHERE EXISTS (SELECT 1 FROM rooms WHERE code = ? AND status = 'started')`,
    )
    .bind(code, JSON.stringify(shared), Date.now(), code)
    .run();
  if (result.meta.changes < 1) return false;
  // 作り直したときは、前のレスバへの票を消す（番号が同じでも、別のレスバなので）
  await db.prepare(`DELETE FROM room_votes WHERE room_code = ?`).bind(code).run();
  return true;
}

/** 部屋に保存されたレスバと、PC がスレッドを開いた時刻（まだなら null）を読み出す。レスバがまだなければ null */
export async function getRoomBattle(code: string): Promise<{ shared: SharedBattle; threadAt: number | null } | null> {
  const db = await getDb();
  const row = await db
    .prepare(`SELECT data, thread_at FROM room_battles WHERE room_code = ?`)
    .bind(code)
    .first<{ data: string; thread_at: number | null }>();
  return row ? { shared: JSON.parse(row.data) as SharedBattle, threadAt: row.thread_at } : null;
}

/** レスバができる前の「出る人」と「最初のつぶやき」を、部屋に覚える。始まった部屋にだけ保存できる。保存できたら true */
export async function savePendingBattle(code: string, pending: PendingBattle): Promise<boolean> {
  const db = await getDb();
  const result = await db
    .prepare(`UPDATE rooms SET pending = ? WHERE code = ? AND status = 'started'`)
    .bind(JSON.stringify(pending), code)
    .run();
  return result.meta.changes === 1;
}

/** 部屋に覚えた「出る人」と「最初のつぶやき」。まだ無ければ null */
export async function getPendingBattle(code: string): Promise<PendingBattle | null> {
  const db = await getDb();
  const row = await db.prepare(`SELECT pending FROM rooms WHERE code = ? AND status = 'started'`).bind(code).first<{ pending: string | null }>();
  return row?.pending ? (JSON.parse(row.pending) as PendingBattle) : null;
}

/** PC がスレッドを開いた時刻（サーバーの時計）を覚える。最初の1回だけ（あとから変えると、スマホの進み方がずれる） */
export async function saveRoomBattleThreadAt(code: string, threadAt: number): Promise<boolean> {
  const db = await getDb();
  const result = await db
    .prepare(`UPDATE room_battles SET thread_at = ? WHERE room_code = ? AND thread_at IS NULL`)
    .bind(threadAt, code)
    .run();
  return result.meta.changes === 1;
}

// ===== レスバのあとの投票 =====

/** 投票の様子。counts（誰に何票）は、締め切ったあとだけ入れる（途中の票の数は、結果発表まで内緒） */
export type VoteStatus = {
  closed: boolean; // 締め切ったか
  closesAt: number | null; // 締め切りの時刻（サーバーの時計）。まだ決まっていなければ null
  total: number; // 入った票の数（だれに入ったかは、締め切るまで出さない）
  counts: number[] | null; // プレイヤーごとの票の数。締め切る前は null
  myChoice: number | null; // この端末が入れたプレイヤー。まだなら null
  opening: string; // レスバの最初のつぶやき（端末が見ているレスバと同じかを確かめるため）
};

/** 部屋のレスバの、投票に使う情報。レスバがまだなければ null */
async function getVoteBase(db: D1, code: string) {
  const row = await db
    .prepare(`SELECT data, thread_at, vote_closed_at FROM room_battles WHERE room_code = ?`)
    .bind(code)
    .first<{ data: string; thread_at: number | null; vote_closed_at: number | null }>();
  if (!row) return null;
  const shared = JSON.parse(row.data) as SharedBattle;
  const deadline = voteDeadline(row.thread_at, shared.battle.turns.length);
  return {
    shared,
    deadline,
    closed: isVoteClosed(row.vote_closed_at, deadline, Date.now()),
  };
}

/** 投票の様子を読む。voterId を渡すと、その端末が入れた相手も返す。レスバがまだなければ null */
export async function getVoteStatus(code: string, voterId: string | null): Promise<VoteStatus | null> {
  const db = await getDb();
  const base = await getVoteBase(db, code);
  if (!base) return null;

  const { results } = await db.prepare(`SELECT voter_id, choice FROM room_votes WHERE room_code = ?`).bind(code).all<{ voter_id: string; choice: number }>();
  const mine = voterId ? results.find((row) => row.voter_id === voterId) : undefined;
  return {
    closed: base.closed,
    closesAt: base.deadline,
    total: results.length,
    counts: base.closed ? countVotes(results.map((row) => row.choice), base.shared.battle.avatars.length) : null,
    myChoice: mine?.choice ?? null,
    opening: base.shared.opening,
  };
}

/** 投票できなかった理由。no_battle = レスバがない、closed = もう締め切った、bad_choice = そんなプレイヤーはいない */
export type VoteFailure = "no_battle" | "closed" | "bad_choice";

/** 票を入れる。同じ端末がもう一度入れたら、新しいほうで上書きする（締め切るまでは入れ直せる） */
export async function saveVote(code: string, voterId: string, choice: number): Promise<{ ok: true } | { ok: false; reason: VoteFailure }> {
  const db = await getDb();
  const base = await getVoteBase(db, code);
  if (!base) return { ok: false, reason: "no_battle" };
  if (base.closed) return { ok: false, reason: "closed" };
  if (choice >= base.shared.battle.avatars.length) return { ok: false, reason: "bad_choice" };
  await db
    .prepare(`INSERT OR REPLACE INTO room_votes (room_code, voter_id, choice, voted_at) VALUES (?, ?, ?, ?)`)
    .bind(code, voterId, choice, Date.now())
    .run();
  return { ok: true };
}

/** 投票を締め切る（PC の「今すぐ結果発表」）。もう締め切っていたら、何もしない。レスバがなければ false */
export async function closeVote(code: string): Promise<boolean> {
  const db = await getDb();
  await db.prepare(`UPDATE room_battles SET vote_closed_at = ? WHERE room_code = ? AND vote_closed_at IS NULL`).bind(Date.now(), code).run();
  const row = await db.prepare(`SELECT 1 AS found FROM room_battles WHERE room_code = ?`).bind(code).first<{ found: number }>();
  return !!row;
}
