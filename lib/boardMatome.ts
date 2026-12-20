// このファイルは何をするか：
// レスバ画面（X 風のタイムライン）に流す「3ちゃんねるのまとめアカウント」の投稿の中身を、掲示板のスレッドから作る。
//   ・いま伸びているスレッド（勢いが強い順）を選ぶ（pickMatome）
//   ・スレ主の1レス目と、いちばん >> で返信されたレス（いちばん盛り上がったレス）を、引用として抜き出す
//   ・言い争い（同じレスに3回以上 >> が付いた）があれば、タイトルの頭に【レスバ勃発】を付ける
// AI は呼ばない（もう掲示板にあるスレッドを見せるだけ）。画面に頼らないので、単体テスト（tests/boardMatome.test.ts）もできる。

import { BOARDS, boardOf, momentumOf, shownCount, type SharedThread } from "./boardRules.ts";

/** タイムラインに出すまとめ投稿1つ分 */
export type MatomeItem = {
  id: string; // スレッドの id（押すと掲示板でこのスレッドを開く）
  title: string; // まとめのタイトル（スレッドのタイトル。言い争いがあれば頭に【レスバ勃発】）
  board: string; // 板の名前（例：グルメ）
  count: number; // いま見えているレスの数
  lines: { no: number; text: string }[]; // 引用するレス（レス番号と、短くした本文）
  createdAt: number; // スレッドが立った時刻
};

/** 引用するレスの長さ（これより長いと「…」で切る） */
export const MATOME_LINE_LENGTH = 40;
/** これより少ないレスしか見えていないスレッドは、まとめない（まだ何も起きていない） */
export const MATOME_MIN_POSTS = 4;
/** 同じレスにこの数以上 >> が付いていたら、言い争いとみなす */
export const QUARREL_ANCHORS = 3;

/** レス本文の先頭の「>>3」などを外して、1行にして短くする */
export function shortLine(text: string, max = MATOME_LINE_LENGTH): string {
  const body = text
    .replace(/^(\s*>>\d+\s*)+/, "")
    .replace(/\s*\n\s*/g, " ")
    .trim();
  return body.length > max ? `${body.slice(0, max)}…` : body;
}

/** 見えているレスのうち、レス番号ごとに >> で返信された数（番号は1から） */
export function anchorCounts(texts: string[]): Map<number, number> {
  const counts = new Map<number, number>();
  texts.forEach((text, i) => {
    const targets = new Set([...text.matchAll(/>>(\d+)/g)].map((m) => Number(m[1])));
    for (const no of targets) if (no >= 1 && no <= i) counts.set(no, (counts.get(no) ?? 0) + 1); // 自分より前のレスだけ数える
  });
  return counts;
}

/** スレッド1つから、まとめ投稿の中身を作る（見えているレスが少なければ null） */
export function toMatome(thread: SharedThread, now: number): MatomeItem | null {
  const count = shownCount(thread, now);
  if (count < MATOME_MIN_POSTS) return null;
  const texts = thread.posts.slice(0, count).map((p) => p.text);
  const anchors = anchorCounts(texts);
  // いちばん >> が付いたレス（スレ主の1レス目は別に出すので外す。同じ数なら前のほう）
  let best = 0;
  let bestCount = 0;
  for (const [no, n] of anchors) {
    if (no === 1) continue;
    if (n > bestCount || (n === bestCount && no < best)) [best, bestCount] = [no, n];
  }
  const lines = [{ no: 1, text: shortLine(texts[0]) }];
  if (best > 0) lines.push({ no: best, text: shortLine(texts[best - 1]) });
  const quarrel = Math.max(0, ...anchors.values()) >= QUARREL_ANCHORS;
  return {
    id: thread.id,
    title: quarrel && !thread.title.startsWith("【") ? `【レスバ勃発】${thread.title}` : thread.title,
    board: BOARDS[boardOf(thread.id)].label,
    count,
    lines,
    createdAt: thread.createdAt,
  };
}

/** いま伸びているスレッドを、勢いが強い順に limit 個まで、まとめ投稿にする */
export function pickMatome(threads: SharedThread[], now: number, limit = 3): MatomeItem[] {
  return threads
    .map((t) => ({ item: toMatome(t, now), momentum: momentumOf(shownCount(t, now), t.createdAt, now) }))
    .filter((x): x is { item: MatomeItem; momentum: number } => x.item !== null)
    .sort((a, b) => b.momentum - a.momentum)
    .slice(0, limit)
    .map((x) => x.item);
}

/** まとめ投稿の本文（タイムラインにそのまま出す） */
export function matomeText(item: MatomeItem): string {
  const quotes = item.lines.map((l) => `${l.no}: ${l.text}`).join("\n");
  return `${item.title}（${item.count}レス）\n\n${quotes}`;
}
