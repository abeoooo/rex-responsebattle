// このファイルは何をするか：
// レスバの発言の「いいね数」を計算する（バトル画面の表示に使う）。
// いいね数 = 審判の点数の合計 × 13 ＋ 発言ごとの小さなばらつき（0〜12）。
// ばらつきは本文から毎回同じに決まるので、何度開いても同じ数になる。

import type { Turn } from "@/types";

/** 文字列から毎回同じ数を作る */
function hashOf(text: string) {
  return [...text].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 100000, 7);
}

/** その発言の（伸びきったときの）いいね数。index は何番目の発言か */
export function likeCount(turn: Turn, index: number) {
  const total = turn.scores.logic + turn.scores.counter + turn.scores.fun;
  return total * 13 + (hashOf(`${index}:${turn.text}`) % 13);
}
