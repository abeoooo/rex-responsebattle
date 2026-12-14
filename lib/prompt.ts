// このファイルは何をするか：
// LLM に渡すプロンプト（指示文）を組み立てる。
// 「レスバの雰囲気」「審判の厳しさ」「お題」を変えたいときはこのファイルだけ直せばOK。

import type { Avatar } from "@/types";

/** 何往復するか（1往復 = 2人が1回ずつ発言） */
export const ROUNDS = 3;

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

/** ユーザープロンプト：今回の2体とお題、出力形式 */
export function buildUserPrompt(a: Avatar, b: Avatar, topic: string) {
  const total = ROUNDS * 2;
  return `お題: ${topic}

${describe(a, "speaker 0")}
${describe(b, "speaker 1")}

speaker 0 から始めて交互に、合計${total}回の発言を作ってください。
次のJSON形式だけを出力してください:
{
  "turns": [
    { "speaker": 0, "text": "発言", "scores": { "logic": 0, "counter": 0, "fun": 0 }, "comment": "審判コメント" }
  ]
}`;
}
