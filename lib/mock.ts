// このファイルは何をするか：
// USE_MOCK=true のときに API が返す「ダミーのレスバ」を作る。
// APIキーがなくても、これを使って画面の開発ができる。
// 発言の数は lib/prompt.ts の ROUNDS × 2（いまは20）とそろえる。

import type { PlayerIndex, Scores } from "@/types";

export type RawTurn = { speaker: PlayerIndex; text: string; scores: Scores; comment: string };

export function mockTurns(): RawTurn[] {
  return [
    { speaker: 0, text: "たけのこの里が一番うまいと思う", scores: { logic: 4, counter: 2, fun: 6 }, comment: "ただのつぶやき、火種は十分" },
    { speaker: 1, text: "いや、きのこの山のほうが上でしょ", scores: { logic: 5, counter: 6, fun: 5 }, comment: "秒で絡みにいった" },
    { speaker: 0, text: "たけのこはクッキーとチョコの一体感が違うんよ", scores: { logic: 6, counter: 6, fun: 4 }, comment: "食感で攻めてきた" },
    { speaker: 1, text: "きのこは軸のクラッカーでチョコの甘さを引き立ててる", scores: { logic: 7, counter: 7, fun: 4 }, comment: "冷静な反論" },
    { speaker: 0, text: "軸とか言ってる時点でもう手抜きじゃん", scores: { logic: 4, counter: 6, fun: 7 }, comment: "言いがかりが雑" },
    { speaker: 1, text: "手抜きじゃなくて計算された構造美だから", scores: { logic: 6, counter: 7, fun: 6 }, comment: "構造美は強い" },
    { speaker: 0, text: "美しさで腹は満たされません", scores: { logic: 5, counter: 6, fun: 7 }, comment: "パンチラインっぽい" },
    { speaker: 1, text: "じゃあ満腹になるまでたけのこ食べてれば？", scores: { logic: 4, counter: 6, fun: 7 }, comment: "煽りが上手い" },
    { speaker: 0, text: "食べてるよ。毎日。幸せだよ", scores: { logic: 3, counter: 4, fun: 8 }, comment: "急に幸せ自慢" },
    { speaker: 1, text: "幸せの基準が低すぎて心配になる", scores: { logic: 5, counter: 7, fun: 8 }, comment: "心配の仕方がひどい" },
    { speaker: 0, text: "売上もたけのこのほうが上って聞いたけど？", scores: { logic: 7, counter: 6, fun: 4 }, comment: "データを出してきた" },
    { speaker: 1, text: "出典は？ 聞いたけどって噂レベルでしょ", scores: { logic: 8, counter: 8, fun: 5 }, comment: "出典要求は正義" },
    { speaker: 0, text: "噂でも勝ってるならそれが民意", scores: { logic: 3, counter: 5, fun: 7 }, comment: "民意を雑に使うな" },
    { speaker: 1, text: "民意で味が決まるならカップ麺が最強になる", scores: { logic: 7, counter: 8, fun: 8 }, comment: "たとえが刺さる" },
    { speaker: 0, text: "カップ麺も最強だからそれでいいよ", scores: { logic: 2, counter: 4, fun: 8 }, comment: "論点がずれてる" },
    { speaker: 1, text: "話そらした時点で負け認めてるよね", scores: { logic: 7, counter: 8, fun: 6 }, comment: "逃がさない" },
    { speaker: 0, text: "負けてない。たけのこは心で食べるもの", scores: { logic: 2, counter: 4, fun: 7 }, comment: "ポエムに逃げた" },
    { speaker: 1, text: "心で食べるなら箱だけ買っとけばいい", scores: { logic: 6, counter: 8, fun: 9 }, comment: "今日いちばんの切り返し" },
    { speaker: 0, text: "……箱もかわいいし、それはそれでアリ", scores: { logic: 3, counter: 4, fun: 8 }, comment: "認めちゃった" },
    { speaker: 1, text: "はい論破。きのこ派に入る準備できた？", scores: { logic: 6, counter: 7, fun: 7 }, comment: "見事な締め" },
  ];
}
