// このファイルは何をするか：
// LLM に渡すプロンプト（指示文）を組み立てる。
// 「レスバの雰囲気」「審判の厳しさ」「お題」を変えたいときはこのファイルだけ直せばOK。

import type { Avatar } from "@/types";

/**
 * AIに1回で作らせる発言の数。バトルはHPが0になるまで続くので、決着がつくくらい多めにする。
 * （ダメージは1発言あたり平均15〜20くらい → 1人あたり6発くらいで HP100 が0になる）
 */
export const TURNS_PER_CALL = 16;

/** 16発言で決着しなかったときに、続きを追加で作らせる最大の回数 */
export const MAX_EXTRA_CALLS = 2;

/** レスバのお題（ランダムで1つ選ぶ） */
export const TOPICS = [
  "きのこの山とたけのこの里、どっちが上か",
  "朝型と夜型、どっちが人生得か",
  "目玉焼きにはソースか醤油か",
  "猫派と犬派、どっちが正しいか",
  "リモートワークと出社、どっちがいいか",
];

export const pickTopic = () => TOPICS[Math.floor(Math.random() * TOPICS.length)];

/** システムプロンプト：AIの役割とルール */
export const SYSTEM_PROMPT = `あなたは「AI分身レスバ」の脚本家 兼 審判です。
2体のAI分身がお題について口論（レスバ）する台本を書き、各発言を審判として採点します。

ルール:
- 各分身は、与えられた「口調」と「ステータス」の個性を強く出して話す。
- 発言は1回あたり60文字以内。相手の直前の発言に反応する。
- 勝敗はHPで別に決めるので、台本の中で口論を終わらせたり、仲直りしたりしない。最後の発言まで言い合いを続ける。
- 悪口は軽いノリにとどめ、差別・下品な表現・実在の人物への攻撃は禁止。
- 審判は各発言を logic（論理性）, counter（反論のうまさ）, fun（面白さ）で 0〜10 の整数で採点し、
  30文字以内のツッコミ風コメントを付ける。
- 出力は指定のJSONのみ。前置きやコードブロック記号（\`\`\`）は付けない。`;

function describe(avatar: Avatar, label: string) {
  const s = avatar.stats;
  return `${label}: ${avatar.name}（${avatar.type}）
  口調: ${avatar.tone}
  ステータス: 論理力${s.logic} / 煽り力${s.provoke} / メンタル${s.mental} / ユーモア${s.humor}（各10点満点）`;
}

/** これまでの発言（続きを作らせるときに渡す） */
export type PastTurn = { speaker: 0 | 1; text: string };

/**
 * ユーザープロンプト：今回の2体とお題、出力形式。
 * history に発言を渡すと「その続き」を作らせる（決着がつかなかったときの延長戦用）。
 */
export function buildUserPrompt(a: Avatar, b: Avatar, topic: string, history: PastTurn[] = []) {
  const first = history.length % 2; // 交互に話すので、次に話すのは発言数で決まる
  const past =
    history.length === 0
      ? ""
      : `\nこれまでの発言:\n${history.map((t) => `speaker ${t.speaker}: ${t.text}`).join("\n")}\n\nこの続きとして、`;
  return `お題: ${topic}

${describe(a, "speaker 0")}
${describe(b, "speaker 1")}
${past}
speaker ${first} から始めて交互に、合計${TURNS_PER_CALL}回の発言を作ってください。
次のJSON形式だけを出力してください:
{
  "turns": [
    { "speaker": 0, "text": "発言", "scores": { "logic": 0, "counter": 0, "fun": 0 }, "comment": "審判コメント" }
  ]
}`;
}
