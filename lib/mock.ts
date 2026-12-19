// このファイルは何をするか：
// USE_MOCK=true のときに API が返す「ダミーのレスバ」を作る。
// APIキーがなくても、これを使って画面の開発ができる。
// バトルはHPが0になるまで続くので、下の発言をくり返して必要な数だけ作る。

import type { PlayerIndex, Scores } from "@/types";
import { TURNS_PER_CALL } from "./prompt.ts"; // テスト（node --test）からも読めるよう、相対パス＋拡張子で書く

export type RawTurn = { speaker: PlayerIndex; text: string; scores: Scores; comment: string };

// ダミーの発言の元ネタ（交互に話す順番で並べる）。足りないときは最初からくり返して使う
const LINES: Omit<RawTurn, "speaker">[] = [
  { text: "まずは結論から言おう。こっちが正しい。異論は認める、聞かないけど。", scores: { logic: 4, counter: 3, fun: 6 }, comment: "聞かないなら認めるな" },
  { text: "根拠ゼロで結論だけ？それ、ただの感想ですよね。", scores: { logic: 7, counter: 8, fun: 5 }, comment: "鋭いカウンター！" },
  { text: "感想こそ人生のスパイス。データより大事なものがあるんだよ。", scores: { logic: 3, counter: 5, fun: 7 }, comment: "開き直りが清々しい" },
  { text: "スパイスかけすぎて味わかんなくなってるやん。", scores: { logic: 5, counter: 7, fun: 8 }, comment: "ツッコミが冴える" },
  { text: "……でも、そういうところ嫌いじゃないよ。", scores: { logic: 2, counter: 4, fun: 6 }, comment: "急にデレるな" },
  { text: "デレても点はあげません。話をそらさないで。", scores: { logic: 6, counter: 7, fun: 6 }, comment: "冷静すぎる" },
  { text: "そらしてない！遠回りして核心に向かってるだけ！", scores: { logic: 4, counter: 5, fun: 7 }, comment: "その道、迷子では？" },
  { text: "地図アプリ貸しましょうか？", scores: { logic: 5, counter: 6, fun: 8 }, comment: "煽りの切れ味よ" },
];

/**
 * ダミーの発言を count 個作る。
 * start は「これまでに何個発言したか」。続きを作るときに、話す順番と元ネタの位置をずらすのに使う。
 */
export function mockTurns(start = 0, count = TURNS_PER_CALL): RawTurn[] {
  return Array.from({ length: count }, (_, i) => {
    const n = start + i;
    return { ...LINES[n % LINES.length], speaker: (n % 2) as PlayerIndex };
  });
}
