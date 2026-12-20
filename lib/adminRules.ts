// このファイルは何をするか：
// 管理画面（/admin）の決まりごと。画面にもデータベースにも頼らない計算だけを置く（単体テスト：tests/adminRules.test.ts）。
//   ・だれが管理者か（環境変数 ADMIN_DISCORD_IDS に書いた Discord のユーザーID の人だけ）
//   ・「どの画面を見ているか」の分け方（URL の道 → 掲示板・Disstter・診断 …）
//   ・「見ている」の数え方：画面を開いているブラウザが、30秒ごとに「見ています」と知らせる（components/ViewBeat.tsx → POST /api/beat）。
//     最後の知らせから ACTIVE_WINDOW_MS 以内の端末を「いま見ている」と数える
//   ・管理用の API（GET /api/admin）が返すデータの形
// 管理者かどうかは、必ずサーバー（app/api/admin/）で確かめる。画面でボタンを隠すだけでは守れないため。

/** 画面を開いているブラウザが「見ています」と知らせる間隔（ミリ秒） */
export const BEAT_INTERVAL_MS = 30_000;
/** 最後の知らせからこの時間（ミリ秒）以内なら「いま見ている」と数える（知らせ2回ぶん＋通信の遅れ） */
export const ACTIVE_WINDOW_MS = 75_000;

// ===== 管理者 =====

/** 環境変数 ADMIN_DISCORD_IDS（カンマ区切りの Discord のユーザーID）を、ID の一覧にする。数字でないものは捨てる */
export function parseAdminIds(raw: string | undefined | null): string[] {
  if (!raw) return [];
  return raw
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter((s) => /^\d{5,25}$/.test(s));
}

/** その Discord のユーザーID の人は管理者か。ログインしていない人（null）・一覧が空のときは、いつも false */
export function isAdminId(userId: string | null | undefined, adminIds: string[]): boolean {
  return !!userId && adminIds.includes(userId);
}

// ===== どの画面か =====

export const SCREENS = ["board", "disstter", "diagnosis", "host", "top", "other"] as const;
export type ScreenKey = (typeof SCREENS)[number];

/** 管理画面に出す、画面の名前 */
export const SCREEN_LABEL: Record<ScreenKey, string> = {
  board: "掲示板",
  disstter: "Disstter（レスバ）",
  diagnosis: "診断",
  host: "待機画面（PC）",
  top: "トップ",
  other: "その他",
};

/** URL の道（例："/thread"）から、どの画面かを決める。管理画面そのもの（/admin）は数えないので null */
export function screenOfPath(path: string): ScreenKey | null {
  if (typeof path !== "string" || !path.startsWith("/")) return null;
  const p = path.split(/[?#]/)[0];
  const under = (base: string) => p === base || p.startsWith(`${base}/`);
  if (under("/admin")) return null;
  if (under("/thread")) return "board";
  if (under("/battle") || under("/winner") || under("/watch")) return "disstter";
  if (under("/diagnosis") || under("/result") || under("/join") || under("/scan")) return "diagnosis";
  if (under("/host")) return "host";
  if (p === "/") return "top";
  return "other";
}

export type DeviceKind = "pc" | "phone";

/** ブラウザの名乗り（User-Agent）から、スマホか PC かを決める */
export const deviceKindOf = (userAgent: string | null | undefined): DeviceKind => (/iPhone|iPad|Android|Mobile/i.test(userAgent ?? "") ? "phone" : "pc");

/** ブラウザが送ってきた端末の番号を確かめる。英数字とハイフンで 8〜64 文字。おかしければ null */
export function normalizeDeviceId(input: unknown): string | null {
  return typeof input === "string" && /^[A-Za-z0-9-]{8,64}$/.test(input) ? input : null;
}

// ===== 日付（日本時間） =====

const JST_OFFSET_MS = 9 * 60 * 60 * 1000;
/** 日本時間の日付（例："2026-12-20"） */
export const jstDay = (now: number) => new Date(now + JST_OFFSET_MS).toISOString().slice(0, 10);
/** 日本時間の「何時台」か（0〜23） */
export const jstHour = (now: number) => new Date(now + JST_OFFSET_MS).getUTCHours();

// ===== 管理用の API が返すデータ =====

/** いま見ている端末1台ぶん */
export type Viewer = {
  device: string; // 端末の番号の先頭だけ（見分ける用。全部は返さない）
  screen: ScreenKey;
  kind: DeviceKind;
  user: string | null; // Discord でログインしている人は、その表示名
  lastAt: number; // 最後に「見ています」と知らせてきた時刻
};

/** 今日の、1時間ごと・画面ごとの見られ方 */
export type HourRow = { hour: number; screen: ScreenKey; devices: number; beats: number };

/** 1日ぶんの遊ばれ方 */
export type PlayDay = {
  day: string;
  viewers: number; // その日に見に来た端末の数（記録を始めた日から）
  rooms: number; // 作られた部屋
  started: number; // そのうち、開始まで行った部屋
  joins: number; // 診断して参加した数（のべ）
  discordUsers: number; // そのうち、Discord でログインした人の数
  battles: number; // 保存されたレスバ
  votes: number; // 投票
};

export type AdminStats = {
  now: number; // サーバーの時刻
  viewers: Viewer[]; // いま見ている端末（最後に知らせてきた順）
  hours: HourRow[]; // 今日の1時間ごと
  days: PlayDay[]; // 日ごと（新しい日が上）
  players: { name: string; plays: number }[]; // よく遊んだ人（Discord でログインした人）
  board: { aiCalls: number; aiCap: number; threads24h: number; threadCap: number };
};

/** いま見ている端末を、画面ごとに数える（多い順。だれもいない画面は出さない） */
export function countByScreen(viewers: Viewer[]): { screen: ScreenKey; pc: number; phone: number }[] {
  const map = new Map<ScreenKey, { screen: ScreenKey; pc: number; phone: number }>();
  for (const v of viewers) {
    const row = map.get(v.screen) ?? { screen: v.screen, pc: 0, phone: 0 };
    row[v.kind] += 1;
    map.set(v.screen, row);
  }
  return [...map.values()].sort((a, b) => b.pc + b.phone - (a.pc + a.phone));
}

/** 知らせの回数を、見ていたおおよその分数にする（30秒ごとに1回なので、2回で1分） */
export const beatsToMinutes = (beats: number) => Math.round((beats * BEAT_INTERVAL_MS) / 60_000);

/**
 * 日ごとの数（表ごとに別々に数えたもの）を、1日1行にまとめる。新しい日が上。
 * parts の各項目は { day, …その表で数えた数 } の一覧。無い数は 0 にする
 */
export function mergeDays(parts: Partial<PlayDay>[][]): PlayDay[] {
  const map = new Map<string, PlayDay>();
  for (const rows of parts) {
    for (const row of rows) {
      if (!row.day) continue;
      const base = map.get(row.day) ?? { day: row.day, viewers: 0, rooms: 0, started: 0, joins: 0, discordUsers: 0, battles: 0, votes: 0 };
      map.set(row.day, { ...base, ...row });
    }
  }
  return [...map.values()].sort((a, b) => (a.day < b.day ? 1 : -1));
}
