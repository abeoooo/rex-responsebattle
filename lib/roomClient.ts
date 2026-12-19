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

import type { Avatar } from "@/types";
import type { PastPerson, Room } from "@/lib/roomRules";
import { estimateServerOffset, type SharedBattle } from "@/lib/sharedBattle";

const ROOM_CODE_KEY = "rex-room-code"; // スマホが参加しようとしている部屋のコード
const PARTICIPANT_ID_KEY = "rex-participant-id"; // 参加したあとにもらう、自分の番号
const BATTLE_ROOM_KEY = "rex-battle-room-code"; // PC がいまレスバをしている部屋のコード（スマホにレスバを渡すため）
const WATCH_ROOM_KEY = "rex-watch-room-code"; // スマホが見ているレスバの部屋のコード（PC の進み具合に合わせるため）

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

/** PC が作ったレスバを取る。まだできていなければ null */
export async function fetchRoomBattle(code: string): Promise<WatchedBattle | null> {
  const sentAt = Date.now();
  const data = await callApi<({ ready: true; threadAt: number | null; serverNow: number } & SharedBattle) | { ready: false }>(
    `/api/rooms/${encodeURIComponent(code)}/battle`,
  );
  if (!data.ready) return null;
  const offset = estimateServerOffset(sentAt, Date.now(), data.serverNow);
  return {
    shared: { opening: data.opening, battle: data.battle },
    threadAt: data.threadAt === null ? null : data.threadAt - offset,
  };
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
