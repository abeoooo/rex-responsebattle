// このファイルは何をするか：
// 管理画面（/admin）のための、データベースの読み書き。サーバー（app/api/）からだけ使う。
//   ・recordBeat … 「この端末が、この画面を見ています」という知らせを1つ記録する（POST /api/beat から呼ぶ）
//   ・readAdminStats … 管理画面に出す数をまとめて読む（GET /api/admin から呼ぶ）
// 記録の置き場所は view_beats という表。1行は「ある日・ある時間帯に、ある端末が、ある画面を見ていた」。
// 知らせが来るたびに、その行の回数（beats）を1つ増やし、最後の時刻（last_at）を書き直す。
//   → 「いま見ている端末」は last_at が新しい行、「時間ごとの見られ方」は行の数（端末の数）と回数（見ていた長さ）で分かる。
// 接続元（IP アドレス）は記録しない。端末の番号は、ブラウザが自分で作った意味のない文字（components/ViewBeat.tsx）。
// 数え方の決まりごとは lib/adminRules.ts にある。

import { MAX_AI_CALLS_PER_DAY, MAX_THREADS_PER_DAY } from "@/lib/boardRules";
import {
  ACTIVE_WINDOW_MS,
  jstDay,
  jstHour,
  mergeDays,
  type AdminStats,
  type DeviceKind,
  type HourRow,
  type PlayDay,
  type ScreenKey,
  type Viewer,
} from "@/lib/adminRules";
import { getDb, type D1 } from "@/lib/roomStore";

/** 日ごとの表に出す日数 */
const DAYS_SHOWN = 7;
/** 「よく遊んだ人」に出す人数 */
const PLAYERS_SHOWN = 30;

// 表がまだなければ作る。サーバーが起動してから最初の1回だけ実行する
let schemaReady = false;

async function getAdminDb(): Promise<D1> {
  const db = await getDb();
  if (!schemaReady) {
    await db.batch([
      db.prepare(
        `CREATE TABLE IF NOT EXISTS view_beats (
          day TEXT NOT NULL,
          hour INTEGER NOT NULL,
          screen TEXT NOT NULL,
          device TEXT NOT NULL,
          kind TEXT NOT NULL,
          user TEXT,
          beats INTEGER NOT NULL,
          last_at INTEGER NOT NULL,
          PRIMARY KEY (day, hour, screen, device)
        )`,
      ),
      db.prepare(`CREATE INDEX IF NOT EXISTS view_beats_last ON view_beats (last_at)`),
    ]);
    schemaReady = true;
  }
  return db;
}

/** 「この端末が、この画面を見ています」を1つ記録する。user は、Discord でログインしている人の表示名（していなければ null） */
export async function recordBeat(beat: { device: string; screen: ScreenKey; kind: DeviceKind; user: string | null; now: number }): Promise<void> {
  const db = await getAdminDb();
  await db
    .prepare(
      `INSERT INTO view_beats (day, hour, screen, device, kind, user, beats, last_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?)
       ON CONFLICT(day, hour, screen, device) DO UPDATE SET
         beats = view_beats.beats + 1,
         last_at = excluded.last_at,
         kind = excluded.kind,
         user = COALESCE(excluded.user, view_beats.user)`,
    )
    .bind(jstDay(beat.now), jstHour(beat.now), beat.screen, beat.device, beat.kind, beat.user, beat.now)
    .run();
}

/**
 * 1つの問い合わせを試す。表がまだ無い（その機能が一度も使われていない）などで失敗したら、空の一覧にする。
 * 管理画面は「見るだけ」なので、1つ読めなくても、ほかの数は出す
 */
async function tryAll<T>(db: D1, sql: string, ...binds: unknown[]): Promise<T[]> {
  try {
    return (
      await db
        .prepare(sql)
        .bind(...binds)
        .all<T>()
    ).results;
  } catch (e) {
    console.warn("[adminStore] 読めなかった問い合わせがあります:", e);
    return [];
  }
}

/** 時刻（ミリ秒）の列を、日本時間の日付にする SQL */
const dayOf = (column: string) => `strftime('%Y-%m-%d', ${column} / 1000 + 32400, 'unixepoch')`;

/** 管理画面に出す数を、まとめて読む */
export async function readAdminStats(now: number): Promise<AdminStats> {
  const db = await getAdminDb();
  const today = jstDay(now);
  const since = now - DAYS_SHOWN * 24 * 60 * 60 * 1000;
  const sinceDay = jstDay(since);

  const [nowRows, hourRows, viewDays, roomDays, joinDays, battleDays, voteDays, playerRows, usage, threads] = await Promise.all([
    // いま見ている端末。画面を移った直後は2行あるので、端末ごとに、いちばん新しい行を使う（SQLite は MAX と同じ行のほかの列を返す）
    tryAll<{ device: string; screen: ScreenKey; kind: DeviceKind; user: string | null; last_at: number }>(
      db,
      `SELECT device, screen, kind, user, MAX(last_at) AS last_at FROM view_beats WHERE last_at > ? GROUP BY device ORDER BY last_at DESC`,
      now - ACTIVE_WINDOW_MS,
    ),
    tryAll<HourRow>(
      db,
      `SELECT hour, screen, COUNT(DISTINCT device) AS devices, SUM(beats) AS beats FROM view_beats WHERE day = ? GROUP BY hour, screen ORDER BY hour`,
      today,
    ),
    tryAll<Partial<PlayDay>>(db, `SELECT day, COUNT(DISTINCT device) AS viewers FROM view_beats WHERE day >= ? GROUP BY day`, sinceDay),
    tryAll<Partial<PlayDay>>(
      db,
      `SELECT ${dayOf("created_at")} AS day, COUNT(*) AS rooms, SUM(CASE WHEN status = 'started' THEN 1 ELSE 0 END) AS started
       FROM rooms WHERE created_at > ? GROUP BY 1`,
      since,
    ),
    // past = 1 は「前に診断した人を呼ぶ」で呼び直した分身なので、診断の数には入れない
    tryAll<Partial<PlayDay>>(
      db,
      `SELECT ${dayOf("joined_at")} AS day, COUNT(*) AS joins, COUNT(DISTINCT discord_id) AS discordUsers
       FROM participants WHERE joined_at > ? AND past = 0 GROUP BY 1`,
      since,
    ),
    tryAll<Partial<PlayDay>>(db, `SELECT ${dayOf("created_at")} AS day, COUNT(*) AS battles FROM battles WHERE created_at > ? GROUP BY 1`, since),
    tryAll<Partial<PlayDay>>(db, `SELECT ${dayOf("voted_at")} AS day, COUNT(*) AS votes FROM room_votes WHERE voted_at > ? GROUP BY 1`, since),
    // Discord でログインした人ごとの、診断した回数。名前は、いちばん新しい参加のときのもの
    tryAll<{ user: string | null; plays: number }>(
      db,
      `SELECT user, COUNT(*) AS plays, MAX(joined_at) AS last_at FROM participants
       WHERE discord_id IS NOT NULL AND past = 0 GROUP BY discord_id ORDER BY plays DESC, last_at DESC LIMIT ?`,
      PLAYERS_SHOWN,
    ),
    tryAll<{ calls: number }>(db, `SELECT calls FROM board_usage WHERE day = ?`, today),
    tryAll<{ n: number }>(db, `SELECT COUNT(*) AS n FROM board_threads WHERE created_at > ?`, now - 24 * 60 * 60 * 1000),
  ]);

  const viewers: Viewer[] = nowRows.map((r) => ({ device: r.device.slice(0, 6), screen: r.screen, kind: r.kind, user: r.user, lastAt: r.last_at }));
  const players = playerRows.map((r) => ({ name: nameOf(r.user), plays: r.plays }));

  return {
    now,
    viewers,
    hours: hourRows,
    days: mergeDays([viewDays, roomDays, joinDays, battleDays, voteDays]),
    players,
    board: {
      aiCalls: usage[0]?.calls ?? 0,
      aiCap: MAX_AI_CALLS_PER_DAY,
      threads24h: threads[0]?.n ?? 0,
      threadCap: MAX_THREADS_PER_DAY,
    },
  };
}

/** participants の user 列（{ name, iconUrl } の JSON）から、表示名を取り出す */
function nameOf(user: string | null): string {
  if (!user) return "（名前なし）";
  try {
    const name = (JSON.parse(user) as { name?: unknown }).name;
    return typeof name === "string" && name ? name : "（名前なし）";
  } catch {
    return "（名前なし）";
  }
}
