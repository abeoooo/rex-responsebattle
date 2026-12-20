// このファイルは何をするか：
// PC が作ったレスバ（最初のつぶやき＋発言の一覧＋勝敗）を、部屋に参加したスマホにも見せるための「形のチェック」。
// PC のバトル画面がレスバを受け取ったら、部屋に送って保存する（app/api/rooms/[code]/battle）。
// スマホの結果画面はそれを待っていて、届いたら同じレスバの画面（/battle）を開く。
//
// できるだけ PC と同じタイミングで発言を出すため、PC がスレッドを開いた時刻（サーバーの時計）も部屋に送る。
// レスバができる前（AI が作っている間）も、スマホが PC と同じ画面にいられるように、
// 「出る人」と「最初のつぶやき」（まだ打っていなければ null）を先に部屋に送る（PendingBattle）。
// どの端末も「スレッドを開いた時刻 + 番号 × TURN_INTERVAL_MS」に発言を出す（端末ごとの時計のズレは、サーバーの時計で直す）。
//
// 誰でも送れるデータなので、ここで形と長さを確かめて、知らない項目は捨てる。
// 人物メモ（avatar.persona）は、レスバの AI に渡すためだけのものなので、ここで外す（スマホには送らない）。
// サーバーにもブラウザにも依存しない（テストしやすいように、純粋な関数だけを置く）。

import { MAX_PLAYERS, MIN_PLAYERS_TO_START, isDiscordIconUrl, parseAvatar } from "./roomRules.ts";
import { SUMMARY_MAX } from "./summary.ts";
import type { Avatar, Battle, PlayerIndex, Scores, Turn } from "@/types";

/** スマホに渡すレスバ。avatars は battle.avatars と同じ（番号が PlayerIndex） */
export type SharedBattle = {
  opening: string; // 最初のつぶやき（1レス目）
  battle: Battle;
};

/** レスバができる前に、スマホに渡すもの。出る人と、最初のつぶやき（PC がまだ打っていなければ null） */
export type PendingBattle = {
  avatars: Avatar[];
  opening: string | null;
};

/** 次の発言を出すまでの時間 */
export const TURN_INTERVAL_MS = 3500;
/** レスバを受け取ってから、最初の発言（1レス目）を出すまでの時間（PC） */
export const FIRST_TURN_DELAY_MS = 500;
/** スレッドを開いた時刻として受け取る範囲（サーバーの時計の前後1分）。外れていたらサーバーの今の時刻にする */
const MAX_CLOCK_GAP_MS = 60_000;

const MAX_OPENING_LENGTH = 200; // 最初のつぶやき（打つ欄は60文字まで）
const MAX_TURNS = 60; // 発言の数の上限（いまは乱戦でも20前後）
const MAX_TURN_TEXT_LENGTH = 500; // 1発言の長さ
const MAX_COMMENT_LENGTH = 500; // 審判のコメントの長さ
const MAX_DAMAGE = 1000;
const SCORE_KEYS: (keyof Scores)[] = ["logic", "counter", "fun"];

const isPlayer = (value: unknown, count: number): value is PlayerIndex =>
  typeof value === "number" && Number.isInteger(value) && value >= 0 && value < count;
const isShortText = (value: unknown, max: number): value is string => typeof value === "string" && value.length <= max;

/** 分身のチェック。人物メモは外し、Discord のアイコンだけは残す */
function parseSharedAvatar(input: unknown): Avatar | null {
  const avatar = parseAvatar(input); // 知らない項目（persona など）は、ここで捨てられる
  if (!avatar) return null;
  const iconUrl = (input as { iconUrl?: unknown }).iconUrl;
  return isDiscordIconUrl(iconUrl) ? { ...avatar, iconUrl } : avatar;
}

/** 1発言のチェック */
function parseTurn(input: unknown, count: number): Turn | null {
  if (typeof input !== "object" || input === null) return null;
  const { speaker, target, text, scores, comment, damage } = input as Record<string, unknown>;
  if (!isPlayer(speaker, count) || !isPlayer(target, count)) return null;
  if (!isShortText(text, MAX_TURN_TEXT_LENGTH) || !isShortText(comment, MAX_COMMENT_LENGTH)) return null;
  if (typeof damage !== "number" || !Number.isFinite(damage) || damage < 0 || damage > MAX_DAMAGE) return null;
  if (typeof scores !== "object" || scores === null) return null;
  const cleanScores = {} as Scores;
  for (const key of SCORE_KEYS) {
    const value = (scores as Record<string, unknown>)[key];
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 10) return null;
    cleanScores[key] = value;
  }
  return { speaker, target, text, scores: cleanScores, comment, damage };
}

/**
 * 送られてきたレスバが正しい形かをチェックする。
 * 正しければ（人物メモを外した）レスバを返し、おかしければ null を返す。
 */
export function parseSharedBattle(input: unknown): SharedBattle | null {
  if (typeof input !== "object" || input === null) return null;
  const { opening, battle } = input as Record<string, unknown>;

  if (typeof opening !== "string") return null;
  const trimmedOpening = opening.trim();
  if (trimmedOpening === "" || trimmedOpening.length > MAX_OPENING_LENGTH) return null;

  if (typeof battle !== "object" || battle === null) return null;
  const { avatars, turns, winner, summary } = battle as Record<string, unknown>;

  const cleanAvatars = parseSharedAvatars(avatars);
  if (!cleanAvatars) return null;

  if (!Array.isArray(turns) || turns.length === 0 || turns.length > MAX_TURNS) return null;
  const cleanTurns: Turn[] = [];
  for (const raw of turns) {
    const turn = parseTurn(raw, cleanAvatars.length);
    if (!turn) return null;
    cleanTurns.push(turn);
  }

  if (winner !== "draw" && !isPlayer(winner, cleanAvatars.length)) return null;

  // 要約は、文字の長さだけ確かめて付ける（無い・おかしいときは付けない）
  const cleanSummary = typeof summary === "string" && summary.trim() !== "" && summary.length <= SUMMARY_MAX + 50 ? summary.trim() : undefined;

  return {
    opening: trimmedOpening,
    battle: { avatars: cleanAvatars, turns: cleanTurns, winner, ...(cleanSummary ? { summary: cleanSummary } : {}) },
  };
}

/** 出る人の一覧のチェック（2〜4人。人物メモは外す） */
function parseSharedAvatars(avatars: unknown): Avatar[] | null {
  if (!Array.isArray(avatars) || avatars.length < MIN_PLAYERS_TO_START || avatars.length > MAX_PLAYERS) return null;
  const clean: Avatar[] = [];
  for (const raw of avatars) {
    const avatar = parseSharedAvatar(raw);
    if (!avatar) return null;
    clean.push(avatar);
  }
  return clean;
}

/** レスバができる前に送られてきたもの（出る人・最初のつぶやき）をチェックする。おかしければ null */
export function parsePendingBattle(input: unknown): PendingBattle | null {
  if (typeof input !== "object" || input === null) return null;
  const { avatars, opening } = input as Record<string, unknown>;
  const cleanAvatars = parseSharedAvatars(avatars);
  if (!cleanAvatars) return null;
  if (opening === null || opening === undefined) return { avatars: cleanAvatars, opening: null };
  if (typeof opening !== "string") return null;
  const trimmed = opening.trim();
  if (trimmed === "" || trimmed.length > MAX_OPENING_LENGTH) return null;
  return { avatars: cleanAvatars, opening: trimmed };
}

/**
 * k 番目の発言（0 から数える）を出す時刻。スレッドを開いた時刻（threadAt）から TURN_INTERVAL_MS ごと。
 * 1レス目（k = 0）はスレッドを開く前に出すので、ここでは決めない（null）。まだスレッドが開かれていなければ null
 */
export function turnDueAt(k: number, threadAt: number | null): number | null {
  if (k === 0 || threadAt === null) return null;
  return threadAt + k * TURN_INTERVAL_MS;
}

/**
 * この端末の時計とサーバーの時計の差（サーバー − この端末）を見積もる。
 * 送った時刻と受け取った時刻の真ん中で、サーバーが serverNow を返したとみなす
 */
export function estimateServerOffset(sentAt: number, receivedAt: number, serverNow: number): number {
  return serverNow - (sentAt + receivedAt) / 2;
}

/** PC から届いた「スレッドを開いた時刻」をチェックする。おかしな値なら、サーバーの今の時刻にする */
export function parseThreadAt(input: unknown, serverNow: number): number {
  if (typeof input !== "number" || !Number.isFinite(input) || Math.abs(input - serverNow) > MAX_CLOCK_GAP_MS) return serverNow;
  return Math.round(input);
}
