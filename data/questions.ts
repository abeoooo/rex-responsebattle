// このファイルは何をするか：
// 診断の質問（20問）と4択の選択肢を置く。採点のルールは lib/diagnosis.ts にある。
// 質問文を直したいときはここの text だけ直せばOK。
// 「4つの軸 × 3問 ＋ 攻撃性4問 ＋ 打たれ強さ4問」の数は変えないこと（1つの軸を3問にすることで、どっちつかずが出ない）。
// 攻撃性・打たれ強さは、レスバの強さ（煽り力・メンタル）に効くので4問ずつにして、細かく分かるようにしている。
// どれも「そう思う」が逆の向きになる質問（direction: -1）を半分入れている。なんでも「そう思う」と答える人でも、偏りにくくするため。
// ただし4つの軸は3問ずつなので、向きが 2対1 になる。その分のかたよりは、採点のとき（lib/diagnosis.ts の calcScores）に差し引いている。
//
// ※ テストから Node で直接読み込むので、このファイルでは「型の import（import type）」以外の import をしないこと。

import type { AnswerValue, Question } from "@/lib/diagnosis";

/** 4択の選択肢（どの質問でも共通）。点数を全部奇数にしているのは lib/diagnosis.ts の AnswerValue を参照 */
export const ANSWER_CHOICES: { label: string; value: AnswerValue }[] = [
  { label: "とてもそう思う", value: 3 },
  { label: "ややそう思う", value: 1 },
  { label: "あまり思わない", value: -1 },
  { label: "全然思わない", value: -3 },
];

/**
 * 質問（上から Q1〜Q20）。
 * direction: 1 =「そう思う」で前の文字（E/S/T/J）に寄る、-1 = 後ろの文字（I/N/F/P）に寄る
 *   攻撃性・打たれ強さでは、1 =「そう思う」で挑発的／鉄メンタルに寄る、-1 = 穏やか／繊細に寄る
 */
export const questions: Question[] = [
  // E（外向）↔ I（内向）
  { text: "大勢の人と過ごすと、元気がわいてくる。", target: "EI", direction: 1 },
  { text: "考えは、口に出す前に頭の中でじっくりまとめたい。", target: "EI", direction: -1 },
  { text: "初対面の人にも、自分から気軽に話しかけられる。", target: "EI", direction: 1 },
  // S（現実）↔ N（直感）
  { text: "新しいことは、具体的な手順や実例から学ぶほうが分かりやすい。", target: "SN", direction: 1 },
  { text: "現実の話より、アイデアや将来の可能性について話すほうが楽しい。", target: "SN", direction: -1 },
  { text: "ひらめきや直感を信じて動くことが多い。", target: "SN", direction: -1 },
  // T（論理）↔ F（感情）
  { text: "何かを決めるときは、気持ちよりも筋が通っているかを優先する。", target: "TF", direction: 1 },
  { text: "相談を受けたら、解決策より先に相手の気持ちに寄り添いたい。", target: "TF", direction: -1 },
  { text: "相手が少し傷ついても、間違いははっきり指摘すべきだと思う。", target: "TF", direction: 1 },
  // J（計画）↔ P（臨機応変）
  { text: "予定は前もってきっちり決めておかないと落ち着かない。", target: "JP", direction: 1 },
  { text: "計画どおりに進めるより、その場の流れで動くほうが好きだ。", target: "JP", direction: -1 },
  { text: "締め切りギリギリになってから本気を出すことが多い。", target: "JP", direction: -1 },
  // 攻撃性（挑発的 ↔ 穏やか）
  { text: "議論で相手を言い負かすと、正直スカッとする。", target: "aggression", direction: 1 },
  { text: "言い争いになりそうなときは、自分から引くことが多い。", target: "aggression", direction: -1 },
  { text: "間違っていると思ったら、相手が目上の人でもはっきり言い返す。", target: "aggression", direction: 1 },
  { text: "強い言葉を使うより、やわらかく言い換えるほうだ。", target: "aggression", direction: -1 },
  // 打たれ強さ（鉄メンタル ↔ 繊細）
  { text: "人から反論されても、あまり気にならない。", target: "resilience", direction: 1 },
  { text: "否定的なコメントを見ると、しばらく引きずってしまう。", target: "resilience", direction: -1 },
  { text: "失敗しても、次の日にはけろっとしている。", target: "resilience", direction: 1 },
  { text: "強く言われると、言い返せずに黙ってしまうことがある。", target: "resilience", direction: -1 },
];
