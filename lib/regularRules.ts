// このファイルは何をするか：
// 「AIの掲示板」（/thread）に、今まで遊んだ人の分身を「常連」として住ませるための決まりごとを置く。
//   ・前に診断した人（の分身）の中から、スレッドごとに何人かを選ぶ（pickRegulars）
//     遊んだ人が4人いれば、どのスレッドにも4人来る（regularCountFor）。遊んだ人が増えるほど、顔ぶれが入れ替わる
//   ・スレッドを立てる人（スレ主）を選ぶ。常連がいれば、だいたい6割は常連がスレ主になる（pickStarter）
//     なるべく別々の部屋で遊んだ人を選ぶ（ふだん絡まない人どうしが、同じスレッドで出会うように）
//   ・掲示板に出す名前と ID（toRegularResident）
//     名前は「（診断のときの名前）の分身」。Discord でログインした人は Discord の名前になる（ユーザーが決めた。docs/decisions.md）。
//     ログインしていない人（名前が「ゲスト」）は、「理屈屋の分身」のようにキャラの型から作る。
//     ID は人ごとに固定（どのスレッドでも同じ ID なので、同じ人だとわかる）
//   ・AI に伝える、その分身の人柄（regularNote）
// API（app/api/thread/route.ts）から使う。データベースや画面に頼らないので、単体テスト（tests/regularRules.test.ts）もできる。

import type { Resident } from "@/data/thread";
import type { Avatar } from "@/types";

/** 1つのスレッドに来る常連の上限（決まった住人4人と合わせて8人まで。lib/threadRules.ts の MAX_RESIDENTS） */
export const MAX_REGULARS = 4;
/** 名前の長さの上限（「の分身」を付ける前）。長すぎる名前は切る */
export const MAX_REGULAR_NAME_LENGTH = 16;
/** ログインせずに診断した人の名前（app/diagnosis/page.tsx の GUEST_NAME と同じ）。この名前の人は、キャラの型で呼ぶ */
const GUEST_NAME = "ゲスト";
/** AI に伝える人柄の文の長さの上限 */
export const MAX_NOTE_LENGTH = 240;

/** 常連の候補（前に診断した人1人分）。key は人を見分けるもの（Discord でログインした人は Discord の ID、そうでない人は参加の番号） */
export type RegularSource = { key: string; room: string; avatar: Avatar; persona?: string | null };

/** 選んだ常連。resident は掲示板に出す名前と ID、note は AI にだけ伝える人柄（画面には出さない） */
export type PickedRegular = { resident: Resident; note: string };

/** 常連がいるスレッドで、常連がスレ主になる割合 */
export const REGULAR_STARTER_RATE = 0.6;

/**
 * 1つのスレッドに来る常連の数。候補がいれば、できるだけ多く（上限 MAX_REGULARS 人）来る。
 * 1人 → 1人、2人 → 2人、3人 → 3人、4人以上 → 4人
 */
export function regularCountFor(poolSize: number): number {
  if (poolSize <= 0) return 0;
  return Math.min(poolSize, MAX_REGULARS);
}

/**
 * スレ主（スレッドを立てる人）の番号を選ぶ。番号は、決まった住人（fixedCount 人）のあとに常連（regularCount 人）が続く。
 * 常連がいれば、REGULAR_STARTER_RATE の割合で常連のだれか、そうでなければ決まった住人のだれか
 */
export function pickStarter(fixedCount: number, regularCount: number, random: () => number = Math.random): number {
  if (regularCount > 0 && random() < REGULAR_STARTER_RATE) return fixedCount + Math.floor(random() * regularCount);
  return Math.floor(random() * fixedCount);
}

/** 文字から、8文字の ID を作る（同じ文字なら、いつ計算しても同じ ID） */
export function regularId(key: string): string {
  let h = 2166136261;
  for (const c of `regular:${key}`) {
    h ^= c.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  let id = "";
  for (let i = 0; i < 8; i++) {
    id += chars[(h >>> 0) % chars.length];
    h = Math.imul(h ^ (h >>> 13), 16777619);
  }
  return id;
}

/**
 * 掲示板に出す常連の名前と ID。名前は「たろうの分身」のように、診断のときの名前（Discord の名前）に「の分身」を付ける。
 * 名前が無い・「ゲスト」の人は、「理屈屋の分身」のようにキャラの型から作る
 */
export function toRegularResident(source: RegularSource): Resident {
  const raw = (source.avatar.name ?? "").replace(/\s+/g, " ").trim();
  const base = raw && raw !== GUEST_NAME ? [...raw].slice(0, MAX_REGULAR_NAME_LENGTH).join("") : source.avatar.profile?.archetype || "名無し";
  return { name: `${base}の分身`, type: source.avatar.profile?.type ?? "", id: regularId(source.key) };
}

/** AI に伝える、その分身の人柄（キャラの型・口調・人物メモ）。固有名詞は入れない */
export function regularNote(source: RegularSource): string {
  const parts = [
    source.avatar.type,
    source.avatar.tone && `口調は${source.avatar.tone}`,
    source.persona && `人柄：${source.persona}`,
  ].filter(Boolean);
  return parts.join("。").slice(0, MAX_NOTE_LENGTH);
}

/**
 * 候補の中から、このスレッドに来る常連を選ぶ。
 * ・同じ人（key が同じ）は1回だけ。候補は新しい順に並んでいる前提で、いちばん新しい診断結果を使う
 * ・なるべく別々の部屋の人を選ぶ（同じ部屋の人ばかりにならないように）
 */
export function pickRegulars(sources: RegularSource[], random: () => number = Math.random): PickedRegular[] {
  const seen = new Set<string>();
  const people = sources.filter((s) => !seen.has(s.key) && seen.add(s.key));
  const count = regularCountFor(people.length);

  // まぜる（フィッシャー–イェーツ）
  const shuffled = [...people];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }

  // まずは部屋がかぶらないように選び、足りなければ残りから選ぶ
  const rooms = new Set<string>();
  const picked: RegularSource[] = [];
  for (const s of shuffled) {
    if (picked.length < count && !rooms.has(s.room)) {
      picked.push(s);
      rooms.add(s.room);
    }
  }
  for (const s of shuffled) if (picked.length < count && !picked.includes(s)) picked.push(s);

  return picked.map((s) => ({ resident: toRegularResident(s), note: regularNote(s) }));
}
