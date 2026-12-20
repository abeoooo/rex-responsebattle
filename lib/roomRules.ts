// このファイルは何をするか：
// 「部屋」のルールを置く（何人まで入れるか、部屋コードの作り方、送られてきた分身のチェック）。
// 部屋 = PC の待機画面に出る QR を読んだ人たちが集まる場所。
// データベースには触らない、計算だけのファイル。データベースを使う処理は lib/roomStore.ts にある。

import type { Avatar, AxisScores, Profile, Stats } from "@/types";
import { characterOf } from "../data/characters.ts";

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

/** 参加者の Discord の情報（Discord でログインして参加したときだけ入る） */
export type RoomUser = {
  name: string; // Discord の表示名
  iconUrl: string; // アイコン画像の URL
};

/** 部屋に参加した1人分のデータ */
export type Participant = {
  id: string; // 参加者ごとの番号（自動で決まる）
  avatar: Avatar; // その人の分身
  joinedAt: number; // 参加した時刻（ミリ秒）
  user: RoomUser | null; // Discord の情報。ログインなしで参加した人は null
  past: boolean; // 前に診断した人を、待機画面から呼んだものか（その場で診断した人は false）
};

/** 前に診断した人（待機画面の「前に診断した人を呼ぶ」の一覧に出す1人分） */
export type PastPerson = {
  id: string; // その人の、前の参加の番号（呼ぶときに、この番号を送る）
  name: string; // Discord の表示名
  iconUrl: string; // アイコン画像の URL
  type: string; // 4文字のタイプ（例："ENTP"）
  archetype: string; // キャラの型（例：「理屈屋」）
  joinedAt: number; // 診断した時刻（ミリ秒）
};

/** 一覧に出す、前に診断した人の数の上限（一覧は待機画面で検索できるので、多めに持っておく） */
export const MAX_PAST_PEOPLE = 200;

/** 部屋 */
export type Room = {
  code: string; // 部屋コード（例："K7QM"）
  status: RoomStatus;
  maxPlayers: number; // 入れる人数の上限
  participants: Participant[]; // 参加した順に並ぶ
  diagnosing: RoomUser[]; // いま診断している途中の人（入口を通ったが、まだ結果を送っていない人）。Discord でログインした人だけ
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
const AXIS_KEYS: (keyof AxisScores)[] = ["EI", "SN", "TF", "JP"];

// 文字数などの上限。診断が作る値より大きめにしてある（診断の文言を変えても、すぐには引っかからないように）
const MAX_NAME_LENGTH = 20;
const MAX_TYPE_LENGTH = 30;
const MAX_TONE_LENGTH = 300; // 口調の説明は LLM に渡すので、長すぎるものは受け取らない
const MAX_LABEL_LENGTH = 30; // タイプ名・キャラの型・攻撃性・打たれ強さ
const MAX_LIST_ITEMS = 8; // 戦い方・弱点の個数
const MAX_LIST_TEXT_LENGTH = 80; // 戦い方・弱点の1つ分の文字数
const MAX_AXIS_SCORE = 99;

const isShortText = (value: unknown, max: number): value is string => typeof value === "string" && value.length <= max;

/** 文字列のリストかをチェックする（戦い方・弱点） */
function parseTextList(input: unknown): string[] | null {
  if (!Array.isArray(input) || input.length > MAX_LIST_ITEMS) return null;
  return input.every((item) => isShortText(item, MAX_LIST_TEXT_LENGTH)) ? [...input] : null;
}

/** 診断結果（profile）の形をチェックする。おかしければ null */
function parseProfile(input: unknown): Profile | null {
  if (typeof input !== "object" || input === null) return null;
  const { type, scores, archetype, aggression, resilience, fightingStyle, weaknesses } = input as Record<string, unknown>;

  if (![type, archetype, aggression, resilience].every((value) => isShortText(value, MAX_LABEL_LENGTH))) return null;

  if (typeof scores !== "object" || scores === null) return null;
  const rawScores = scores as Record<string, unknown>;
  const cleanScores = {} as AxisScores;
  for (const key of AXIS_KEYS) {
    const value = rawScores[key];
    if (typeof value !== "number" || !Number.isInteger(value) || Math.abs(value) > MAX_AXIS_SCORE) return null;
    cleanScores[key] = value;
  }

  const cleanStyle = parseTextList(fightingStyle);
  const cleanWeaknesses = parseTextList(weaknesses);
  if (!cleanStyle || !cleanWeaknesses) return null;

  return {
    type: type as string,
    scores: cleanScores,
    archetype: archetype as string,
    // 言葉の中身（「挑発的」など）は診断側で決めるので、ここでは文字数だけを見る
    aggression: aggression as Profile["aggression"],
    resilience: resilience as Profile["resilience"],
    fightingStyle: cleanStyle,
    weaknesses: cleanWeaknesses,
  };
}

/**
 * スマホから送られてきたデータが、正しい分身の形かをチェックする。
 * 正しければ分身を返し、おかしければ null を返す。
 * （誰でも送れるデータなので、長すぎる文字や範囲外の数字をここで弾く。知らない項目は捨てる）
 */
export function parseAvatar(input: unknown): Avatar | null {
  if (typeof input !== "object" || input === null) return null;
  const { name, type, tone, stats, profile } = input as Record<string, unknown>;

  if (typeof name !== "string") return null;
  const trimmedName = name.trim();
  if (trimmedName === "" || trimmedName.length > MAX_NAME_LENGTH) return null;
  if (!isShortText(type, MAX_TYPE_LENGTH) || !isShortText(tone, MAX_TONE_LENGTH)) return null;

  if (typeof stats !== "object" || stats === null) return null;
  const rawStats = stats as Record<string, unknown>;
  const cleanStats = {} as Stats;
  for (const key of STAT_KEYS) {
    const value = rawStats[key];
    if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 10) return null;
    cleanStats[key] = value;
  }

  const cleanProfile = parseProfile(profile);
  if (!cleanProfile) return null;

  return { name: trimmedName, type, tone, stats: cleanStats, profile: cleanProfile };
}

/** 前の参加の記録1件（データベースから読み出したままの形） */
export type PastRecord = {
  id: string;
  discordId: string; // Discord のユーザーID（同じ人を1人にまとめるのに使う）
  avatar: Avatar;
  user: RoomUser;
  joinedAt: number;
};

/**
 * 前の参加の記録から、「前に診断した人」の一覧を作る。
 *   - 同じ人が何回も診断していたら、いちばん新しい結果だけを残す
 *   - もうこの部屋にいる人（inRoomDiscordIds）は出さない
 *   - 新しい順に、MAX_PAST_PEOPLE 人まで
 */
export function listPastPeople(records: PastRecord[], inRoomDiscordIds: string[]): PastPerson[] {
  const skip = new Set(inRoomDiscordIds);
  const people: PastPerson[] = [];
  for (const record of [...records].sort((a, b) => b.joinedAt - a.joinedAt)) {
    if (skip.has(record.discordId)) continue;
    skip.add(record.discordId); // 同じ人の古い結果は、このあと出てきても飛ばす
    people.push({
      id: record.id,
      name: record.user.name,
      iconUrl: record.user.iconUrl,
      type: record.avatar.profile.type,
      archetype: record.avatar.profile.archetype,
      joinedAt: record.joinedAt,
    });
    if (people.length >= MAX_PAST_PEOPLE) break;
  }
  return people;
}

/**
 * 検索のために、文字をそろえる。
 * 大文字と小文字、全角と半角（例：「ＡＢＣ」と「abc」）、カタカナとひらがな（例：「ケトロン」と「けとろん」）を同じものとして扱う。
 */
function normalizeForSearch(text: string): string {
  return text
    .normalize("NFKC") // 全角の英数字や半角カタカナを、ふつうの形にそろえる
    .toLowerCase()
    .replace(/[\u30a1-\u30f6]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60)); // カタカナ → ひらがな
}

/**
 * 前に診断した人の一覧を、言葉でしぼり込む。名前・タイプ（例：ENTP）・キャラの名前（例：屁理屈ジャグラー）・キャラの型（例：理屈屋）のどれかに含まれていれば残す。
 * 空白で区切って2つ以上の言葉を入れたら、全部に当てはまる人だけを残す（例：「たろう entp」）。
 * 何も入れていなければ、全員をそのまま返す。
 */
export function searchPastPeople(people: PastPerson[], query: string): PastPerson[] {
  const words = normalizeForSearch(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return people;
  return people.filter((person) => {
    const target = normalizeForSearch(`${person.name} ${person.type} ${characterOf(person.type)?.name ?? ""} ${person.archetype}`);
    return words.every((word) => target.includes(word));
  });
}

/** バトルを始められる状態か（待機中で、必要な人数がそろっている） */
export function canStart(room: Room): boolean {
  return room.status === "waiting" && room.participants.length >= MIN_PLAYERS_TO_START;
}

/** Discord のアイコンの URL か（それ以外の場所の画像は、画面に出さない） */
export function isDiscordIconUrl(url: unknown): url is string {
  return typeof url === "string" && url.startsWith("https://cdn.discordapp.com/");
}

/** 参加者の分身に、Discord のアイコン（あれば）を付けて返す。バトル画面でアイコンを出すため */
function avatarWithIcon(participant: Participant): Avatar {
  const iconUrl = participant.user?.iconUrl;
  return isDiscordIconUrl(iconUrl) ? { ...participant.avatar, iconUrl } : participant.avatar;
}

/**
 * バトルに出る分身を選ぶ。部屋にいる全員（最大 MAX_PLAYERS 人）が、参加した順に出る。
 * 2人なら1対1、3〜4人なら乱戦（ルールは lib/battle.ts）。
 * Discord でログインして参加した人は、分身に Discord のアイコンも付ける。
 */
export function pickFighters(participants: Participant[]): Avatar[] | null {
  if (participants.length < MIN_PLAYERS_TO_START) return null;
  return participants.slice(0, MAX_PLAYERS).map(avatarWithIcon);
}
