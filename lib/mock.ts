// このファイルは何をするか：
// USE_MOCK=true のときに API が返す「ダミーのレスバ」を作る。
// APIキーがなくても、これを使って画面の開発ができる。

import type { PlayerIndex, Scores } from "@/types";

export type RawTurn = { speaker: PlayerIndex; text: string; scores: Scores; comment: string };

export function mockTurns(): RawTurn[] {
  return [
    { speaker: 0, text: "まずは結論から言おう。こっちが正しい。異論は認める、聞かないけど。", scores: { logic: 4, counter: 3, fun: 6 }, comment: "聞かないなら認めるな" },
    { speaker: 1, text: "根拠ゼロで結論だけ？それ、ただの感想ですよね。", scores: { logic: 7, counter: 8, fun: 5 }, comment: "鋭いカウンター！" },
    { speaker: 0, text: "感想こそ人生のスパイス。データより大事なものがあるんだよ。", scores: { logic: 3, counter: 5, fun: 7 }, comment: "開き直りが清々しい" },
    { speaker: 1, text: "スパイスかけすぎて味わかんなくなってるやん。", scores: { logic: 5, counter: 7, fun: 8 }, comment: "ツッコミが冴える" },
    { speaker: 0, text: "……でも、そういうところ嫌いじゃないよ。", scores: { logic: 2, counter: 4, fun: 6 }, comment: "急にデレるな" },
    { speaker: 1, text: "デレても点はあげません。はい論破。", scores: { logic: 6, counter: 7, fun: 7 }, comment: "見事な締め" },
  ];
}
