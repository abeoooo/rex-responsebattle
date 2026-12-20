// このファイルは何をするか：
// 画面（ブラウザ側）から「部屋」を使うための関数を置く。中身は /api/rooms を呼んでいるだけ。
//
// スマホ側の使い方（診断が終わったとき）:
//   import { getJoinedRoomCode, submitAvatarToRoom } from "@/lib/roomClient";
//
//   if (getJoinedRoomCode()) {            // QR から来た人だけ、部屋コードが入っている
//     await submitAvatarToRoom(avatar);   // 自分の分身を部屋に送る → PC の待機画面に出る
//   }
//
// 失敗したとき（満員・もう始まっている など）は、日本語のメッセージ付きのエラーが投げられる:
//   try { await submitAvatarToRoom(avatar); } catch (e) { alert((e as Error).message); }
//
// レスバのあとの投票（勝敗画面 /winner が使う）:
//   fetchVote(code) で投票の様子を見る → スマホは sendVote(code, プレイヤーの番号) で票を入れる
//   → PC は closeVote(code) で早めに締め切れる（締め切り時刻になると、自動で締め切られる）

import type { Avatar } from "@/types";
import type { PastPerson, Room } from "@/lib/roomRules";
import { estimateServerOffset, type PendingBattle, type SharedBattle } from "@/lib/sharedBattle";

const ROOM_CODE_KEY = "rex-room-code"; // スマホが参加しようとしている部屋のコード
const PARTICIPANT_ID_KEY = "rex-participant-id"; // 参加したあとにもらう、自分の番号
const BATTLE_ROOM_KEY = "rex-battle-room-code"; // PC がいまレスバをしている部屋のコード（スマホにレスバを渡すため）
const WATCH_ROOM_KEY = "rex-watch-room-code"; // スマホが見ているレスバの部屋のコード（PC の進み具合に合わせるため）
const VOTER_ID_KEY = "rex-voter-id"; // 投票に使う、この端末の番号（1つの端末につき1票にするため）
const VOTE_TIMEOUT_MS = 8000; // 投票の様子を見に行って、返事を待つ長さ

/** API を呼んで、失敗したら日本語メッセージ付きのエラーを投げる */
async function callApi<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, { cache: "no-store", ...init });
  } catch {
    throw new Error("通信できませんでした。電波を確認して、もう一度試してください。");
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error ?? "エラーが発生しました");
  return data as T;
}

// ===== PC（待機画面）が使う =====

/** 新しい部屋を作る */
export const createRoom = () => callApi<Room>("/api/rooms", { method: "POST" });

/** 部屋の今の状態を取る */
export const fetchRoom = (code: string) => callApi<Room>(`/api/rooms/${encodeURIComponent(code)}`);

/** バトルを始める（これ以降、新しい人は参加できない） */
export const startRoom = (code: string) => callApi<Room>(`/api/rooms/${encodeURIComponent(code)}/start`, { method: "POST" });

/** この部屋に呼べる「前に診断した人」の一覧を取る */
export const fetchPastPeople = (code: string) =>
  callApi<{ people: PastPerson[] }>(`/api/rooms/${encodeURIComponent(code)}/past`).then((data) => data.people);

/** レスバをする部屋を覚える（待機画面が「開始」のときに呼ぶ）。バトル画面はこの部屋にレスバを送る */
export function setBattleRoomCode(code: string) {
  sessionStorage.setItem(BATTLE_ROOM_KEY, code);
  sessionStorage.removeItem(WATCH_ROOM_KEY); // この端末は PC（レスバを作る側）。見る側ではない
}

/** レスバをしている部屋のコード。PC の待機画面から始めていなければ null */
export function getBattleRoomCode(): string | null {
  return sessionStorage.getItem(BATTLE_ROOM_KEY);
}

/**
 * 受け取ったレスバを部屋に送る（同じ部屋のスマホにも、同じレスバが出る）。
 * この端末の時計とサーバーの時計の差（サーバー − この端末、ミリ秒）を返す
 */
export async function shareBattleToRoom(code: string, shared: SharedBattle): Promise<number> {
  const sentAt = Date.now();
  const { serverNow } = await callApi<{ serverNow: number }>(`/api/rooms/${encodeURIComponent(code)}/battle`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(shared),
  });
  return estimateServerOffset(sentAt, Date.now(), serverNow);
}

/** レスバができる前に、出る人と最初のつぶやき（まだなら null）を部屋に送る。スマホは、これで PC と同じ画面に移る */
export const sharePendingToRoom = (code: string, pending: PendingBattle) =>
  callApi<{ ok: true }>(`/api/rooms/${encodeURIComponent(code)}/battle`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ pending }),
  });

/** PC がスレッドを開いた時刻（サーバーの時計）を部屋に送る。スマホはこの時刻を基準に発言を出す */
export const sendThreadOpenedAt = (code: string, threadAt: number) =>
  callApi<{ ok: true }>(`/api/rooms/${encodeURIComponent(code)}/battle`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ threadAt }),
  });

/** 前に診断した人を、この部屋に呼ぶ（id は一覧でもらった番号）。呼んだあとの部屋が返る */
export const callPastPerson = (code: string, id: string) =>
  callApi<Room>(`/api/rooms/${encodeURIComponent(code)}/past`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id }),
  });

/** 呼んだ人を、部屋から外す（participantId は部屋の参加者の番号）。外したあとの部屋が返る */
export const removePastPerson = (code: string, participantId: string) =>
  callApi<Room>(`/api/rooms/${encodeURIComponent(code)}/past?id=${encodeURIComponent(participantId)}`, { method: "DELETE" });

// ===== スマホが使う =====

/** QR から来たときに覚えた部屋コード。QR から来ていなければ null */
export function getJoinedRoomCode(): string | null {
  return sessionStorage.getItem(ROOM_CODE_KEY);
}

/** 部屋コードを覚える（QR の入口 /join が呼ぶ）。null を渡すと忘れる */
export function setJoinedRoomCode(code: string | null) {
  if (code) {
    sessionStorage.setItem(ROOM_CODE_KEY, code);
  } else {
    sessionStorage.removeItem(ROOM_CODE_KEY);
  }
  sessionStorage.removeItem(PARTICIPANT_ID_KEY);
}

/**
 * 「診断を始めた」と部屋に知らせる（QR の入口 /join が呼ぶ）。PC の待機画面に「診断中」と出る。
 * 知らせられなくても診断はできるので、失敗しても何もしない（返事も待たない）。
 */
export function announceDiagnosing(code: string): void {
  fetch(`/api/rooms/${encodeURIComponent(code)}/enter`, { method: "POST", keepalive: true }).catch(() => {});
}

/** 部屋に参加済みなら、自分の番号。まだなら null */
export function getParticipantId(): string | null {
  return sessionStorage.getItem(PARTICIPANT_ID_KEY);
}

/** 見ているレスバの部屋を覚える（結果画面が /battle へ移るときに呼ぶ）。null を渡すと忘れる */
export function setWatchRoomCode(code: string | null) {
  if (code) {
    sessionStorage.setItem(WATCH_ROOM_KEY, code);
  } else {
    sessionStorage.removeItem(WATCH_ROOM_KEY);
  }
}

/** 見ているレスバの部屋のコード。PC から届いたレスバを見ていなければ null */
export function getWatchRoomCode(): string | null {
  return sessionStorage.getItem(WATCH_ROOM_KEY);
}

/** 部屋から取ったレスバ。threadAt は PC がスレッドを開いた時刻を「この端末の時計」に直したもの（まだなら null） */
export type WatchedBattle = { shared: SharedBattle; threadAt: number | null };

/**
 * 部屋の進み具合を取る。
 *   watched … PC が作ったレスバ（まだできていなければ null）
 *   pending … レスバができる前の、出る人と最初のつぶやき（PC がまだバトル画面を開いていなければ null）
 */
export async function fetchRoomProgress(code: string): Promise<{ watched: WatchedBattle | null; pending: PendingBattle | null }> {
  const sentAt = Date.now();
  const data = await callApi<
    ({ ready: true; threadAt: number | null; serverNow: number } & SharedBattle) | { ready: false; pending?: PendingBattle | null }
  >(`/api/rooms/${encodeURIComponent(code)}/battle`);
  if (!data.ready) return { watched: null, pending: data.pending ?? null };
  const offset = estimateServerOffset(sentAt, Date.now(), data.serverNow);
  return {
    watched: { shared: { opening: data.opening, battle: data.battle }, threadAt: data.threadAt === null ? null : data.threadAt - offset },
    pending: null,
  };
}

/** PC が作ったレスバを取る。まだできていなければ null */
export async function fetchRoomBattle(code: string): Promise<WatchedBattle | null> {
  return (await fetchRoomProgress(code)).watched;
}

/** 自分の分身を部屋に送る（= 部屋に参加する）。PC の待機画面に分身が出る */
export async function submitAvatarToRoom(avatar: Avatar): Promise<void> {
  const code = getJoinedRoomCode();
  if (!code) throw new Error("部屋に入っていません。PC の画面の QR コードを読み取ってください。");
  if (getParticipantId()) return; // もう送ってあるなら、二重に送らない

  const { participantId } = await callApi<{ participantId: string }>(`/api/rooms/${encodeURIComponent(code)}/join`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ avatar }),
  });
  sessionStorage.setItem(PARTICIPANT_ID_KEY, participantId);
}

// ===== レスバのあとの投票（勝敗画面 /winner が使う） =====

/** 投票の様子。closesAt は締め切りの時刻を「この端末の時計」に直したもの（まだ決まっていなければ null） */
export type VoteView = {
  closed: boolean;
  closesAt: number | null;
  total: number; // 入った票の数
  counts: number[] | null; // プレイヤーごとの票の数（締め切ったあとだけ）
  myChoice: number | null; // この端末が入れたプレイヤー
  opening: string; // 部屋のレスバの最初のつぶやき
};

/** 投票に使う、この端末の番号。なければ作って覚える（タブを閉じても同じ番号を使う） */
export function getVoterId(): string {
  try {
    const saved = localStorage.getItem(VOTER_ID_KEY);
    if (saved) return saved;
  } catch {
    // 覚えられない設定のブラウザ。毎回新しい番号になるが、投票はできる
  }
  // crypto.randomUUID は https でしか使えない（PC の IP アドレスで開いたスマホでは無い）ので、そのときは Math.random で作る
  const id =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join("");
  try {
    localStorage.setItem(VOTER_ID_KEY, id);
  } catch {
    // 上と同じ
  }
  return id;
}

/** 投票の様子を見る。部屋にレスバがまだなければ null */
export async function fetchVote(code: string): Promise<VoteView | null> {
  const sentAt = Date.now();
  // 電波が悪くて返事が来ないまま待ち続けないように、VOTE_TIMEOUT_MS で打ち切る（失敗として扱い、次の回でやり直す）
  const signal = typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(VOTE_TIMEOUT_MS) : undefined;
  const data = await callApi<({ ready: true; serverNow: number; closesAt: number | null } & Omit<VoteView, "closesAt">) | { ready: false }>(
    `/api/rooms/${encodeURIComponent(code)}/vote?voter=${encodeURIComponent(getVoterId())}`,
    { signal },
  );
  if (!data.ready) return null;
  const offset = estimateServerOffset(sentAt, Date.now(), data.serverNow);
  return {
    closed: data.closed,
    closesAt: data.closesAt === null ? null : data.closesAt - offset,
    total: data.total,
    counts: data.counts,
    myChoice: data.myChoice,
    opening: data.opening,
  };
}

/** 票を入れる（スマホ）。締め切るまでは入れ直せる */
export const sendVote = (code: string, choice: number) =>
  callApi<{ ok: true }>(`/api/rooms/${encodeURIComponent(code)}/vote`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ voterId: getVoterId(), choice }),
  });

/** 投票を締め切る（PC の「今すぐ結果発表」） */
export const closeVote = (code: string) => callApi<{ ok: true }>(`/api/rooms/${encodeURIComponent(code)}/vote`, { method: "PATCH" });
