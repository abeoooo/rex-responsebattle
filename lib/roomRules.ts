// このファイルは何をするか：
// 「部屋」のルールを置く（何人まで入れるか、部屋コードの作り方、送られてきた分身のチェック）。
// 部屋 = PC の待機画面に出る QR を読んだ人たちが集まる場所。
// データベースには触らない、計算だけのファイル。データベースを使う処理は lib/roomStore.ts にある。

import type { Avatar, Stats } from "@/types";

/** 1つの部屋に入れる人数の上限 */
export const MAX_PLAYERS = 4;
/** バトルを始めるのに必要な人数 */
export const MIN_PLAYERS_TO_START = 2;
/** 部屋コードの文字数 */
export const ROOM_CODE_LENGTH = 4;

// 部屋コードに使う文字。読み間違えやすい 0 と O、1 と I は入れていない（全部で32文字）
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** 部屋の状態。waiting = 参加者を待っている、started = バトルが始まった */
export type RoomStatus = "waiting" | "started";

/** 部屋に参加した1人分のデータ */
export type Participant = {
  id: string; // 参加者ごとの番号（自動で決まる）
  avatar: Avatar; // その人の分身
  joinedAt: number; // 参加した時刻（ミリ秒）
};

/** 部屋 */
export type Room = {
  code: string; // 部屋コード（例："K7QM"）
  status: RoomStatus;
  maxPlayers: number; // 入れる人数の上限
  participants: Participant[]; // 参加した順に並ぶ
};

/** 部屋コードをランダムに作る（例："K7QM"） */
export function generateRoomCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(ROOM_CODE_LENGTH));
  return Array.from(bytes, (b) => CODE_CHARS[b % CODE_CHARS.length]).join("");
}

/**
 * 入力された部屋コードを整える（前後の空白を消して大文字にする）。
 * 部屋コードとしておかしい文字列なら null を返す。
 */
export function normalizeRoomCode(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const code = input.trim().toUpperCase();
  if (code.length !== ROOM_CODE_LENGTH) return null;
  return [...code].every((ch) => CODE_CHARS.includes(ch)) ? code : null;
}

const STAT_KEYS: (keyof Stats)[] = ["logic", "provoke", "mental", "humor"];
const MAX_NAME_LENGTH = 20;
const MAX_TYPE_LENGTH = 30;
const MAX_TONE_LENGTH = 120;

/**
 * スマホから送られてきたデータが、正しい分身の形かをチェックする。
 * 正しければ分身を返し、おかしければ null を返す。
 * （誰でも送れるデータなので、長すぎる文字や範囲外の数字をここで弾く）
 */
export function parseAvatar(input: unknown): Avatar | null {
  if (typeof input !== "object" || input === null) return null;
  const { name, type, tone, stats } = input as Record<string, unknown>;

  if (typeof name !== "string" || typeof type !== "string" || typeof tone !== "string") return null;
  const trimmedName = name.trim();
  if (trimmedName === "" || trimmedName.length > MAX_NAME_LENGTH) return null;
  if (type.length > MAX_TYPE_LENGTH || tone.length > MAX_TONE_LENGTH) return null;

  if (typeof stats !== "object" || stats === null) return null;
  const rawStats = stats as Record<string, unknown>;
  const cleanStats = {} as Stats;
  for (const key of STAT_KEYS) {
    const value = rawStats[key];
    if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 10) return null;
    cleanStats[key] = value;
  }

  return { name: trimmedName, type, tone, stats: cleanStats };
}

/** バトルを始められる状態か（待機中で、必要な人数がそろっている） */
export function canStart(room: Room): boolean {
  return room.status === "waiting" && room.participants.length >= MIN_PLAYERS_TO_START;
}

/**
 * バトルに出る2体を選ぶ。
 * いまは「先に参加した2人」。3人以上でどう戦うかのルールが決まったら、ここを差し替える。
 */
export function pickFighters(participants: Participant[]): [Avatar, Avatar] | null {
  if (participants.length < MIN_PLAYERS_TO_START) return null;
  return [participants[0].avatar, participants[1].avatar];
}
