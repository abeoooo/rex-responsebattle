// このファイルは何をするか：
// レスバの発言の「いいね・リポスト・表示回数」と、その伸び方を決める（バトル画面の表示に使う）。
// 本物の X に近づけるため、ふつうの発言は小さい数で、ゆっくり伸びる。
// 審判の点数がいちばん高い発言（HIT_TURNS 個）だけが「バズる」：途中から一気に伸びて、数百〜千いいねになる。
//   ふつうの発言 … いいね 数件〜40件ほど。投稿直後から少しずつ増え、NORMAL_GROW_MS でほぼ止まる
//   バズった発言 … いいね 800〜1,600件ほど。最初はふつうと同じくらいで、途中から一気に増える（BUZZ_GROW_MS で伸びきる）
// 表示回数は、いいねの数十倍（いいねは表示の 1〜3% くらい。本物の X もこのくらい）。リポストは、いいねの 1/5〜1/9 くらい。
// ばらつきは本文から毎回同じに決まるので、何度開いても同じ数になる（PC とスマホでも同じ）。

import type { Turn } from "@/types";

/** 数字（いいね・リポスト・表示回数） */
export type PostCounts = { likes: number; reposts: number; views: number };

/** バズる発言の数（審判の点数が高い順） */
export const HIT_TURNS = 2;
/** ふつうの発言が、伸びきるまでの時間 */
export const NORMAL_GROW_MS = 30_000;
/** バズった発言が、伸びきるまでの時間 */
export const BUZZ_GROW_MS = 45_000;

/** 文字列から毎回同じ数を作る */
function hashOf(text: string) {
  return [...text].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 100000, 7);
}

const scoreOf = (t: Turn) => t.scores.logic + t.scores.counter + t.scores.fun;

/** バズる発言の番号（審判の点数の合計が高い順に HIT_TURNS 個。同じ点なら先の発言） */
export function hitTurns(turns: Turn[]): Set<number> {
  const order = turns.map((t, i) => ({ i, score: scoreOf(t) })).sort((a, b) => b.score - a.score || a.i - b.i);
  return new Set(order.slice(0, HIT_TURNS).map((o) => o.i));
}

/** その発言の、伸びきったときの数字。hit = バズる発言か */
export function turnCounts(turn: Turn, index: number, hit: boolean): PostCounts {
  const total = scoreOf(turn);
  const h = (salt: string) => hashOf(`${index}:${salt}:${turn.text}`);
  if (hit) {
    const likes = 400 + total * 25 + (h("l") % 500);
    return { likes, reposts: Math.round(likes / 5), views: likes * (45 + (h("v") % 20)) };
  }
  const likes = 3 + Math.round(total * 1.1) + (h("l") % 9);
  return { likes, reposts: Math.floor(likes / 9), views: likes * (40 + (h("v") % 35)) + 60 + (h("w") % 200) };
}

/** 伸び具合（0〜1）の分だけの数字 */
export function grown(c: PostCounts, growth: number): PostCounts {
  return { likes: Math.round(c.likes * growth), reposts: Math.round(c.reposts * growth), views: Math.round(c.views * growth) };
}

/**
 * 投稿してからの時間（ミリ秒）から、伸び具合（0〜1）を出す。
 *   ふつう … 最初が速く、だんだんゆっくり（投稿直後に数件付いて、あとは少しずつ）
 *   バズ   … 最初はゆっくり、途中から一気に増える
 */
export function growthAt(elapsedMs: number, hit: boolean): number {
  const x = Math.min(1, Math.max(0, elapsedMs / (hit ? BUZZ_GROW_MS : NORMAL_GROW_MS)));
  return hit ? x * x : 1 - (1 - x) * (1 - x);
}

/** いちばん長く伸びる時間（これを過ぎたら、数字はもう変わらない） */
export const MAX_GROW_MS = Math.max(NORMAL_GROW_MS, BUZZ_GROW_MS);
