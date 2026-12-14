// このファイルは何をするか：
// 診断の質問データと、「回答 → 分身（Avatar）」に変換する関数を置く。
// 質問を増やしたい・変えたいときは questions 配列だけ直せばOK。

import type { Avatar, Stats } from "@/types";

/** 選択肢。選ぶと effect の分だけステータスが増減する */
export type Choice = {
  label: string;
  effect: Partial<Stats>;
};

export type Question = {
  text: string;
  choices: Choice[];
};

// ===== 仮の質問（5問）=====
export const questions: Question[] = [
  {
    text: "友達と意見が割れた。どうする？",
    choices: [
      { label: "データを出して説得する", effect: { logic: 2 } },
      { label: "「え、本気で言ってる？」と返す", effect: { provoke: 2 } },
      { label: "ボケて場を和ませる", effect: { humor: 2 } },
      { label: "気にせず自分の道を行く", effect: { mental: 2 } },
    ],
  },
  {
    text: "SNSで炎上しかけた。まず何をする？",
    choices: [
      { label: "事実関係を整理して説明する", effect: { logic: 1, mental: 1 } },
      { label: "燃料を追加投下する", effect: { provoke: 2, mental: 1, logic: -1 } },
      { label: "ネタにして笑いに変える", effect: { humor: 2 } },
      { label: "スマホを置いて寝る", effect: { mental: 2 } },
    ],
  },
  {
    text: "好きな言葉に近いのは？",
    choices: [
      { label: "根拠は？", effect: { logic: 2 } },
      { label: "それってあなたの感想ですよね", effect: { provoke: 2 } },
      { label: "面白ければ正義", effect: { humor: 2 } },
      { label: "なんとかなる", effect: { mental: 2 } },
    ],
  },
  {
    text: "議論で負けそう。そのとき？",
    choices: [
      { label: "相手の矛盾を探す", effect: { logic: 1, provoke: 1 } },
      { label: "声を大きくする", effect: { provoke: 2, logic: -1 } },
      { label: "話題をすり替えて笑わせる", effect: { humor: 1, provoke: 1 } },
      { label: "負けを認めて次に備える", effect: { mental: 2, logic: 1 } },
    ],
  },
  {
    text: "休日の過ごし方は？",
    choices: [
      { label: "本や論文を読む", effect: { logic: 2 } },
      { label: "レスバを観戦する", effect: { provoke: 1, humor: 1 } },
      { label: "お笑いライブに行く", effect: { humor: 2 } },
      { label: "サウナでととのう", effect: { mental: 2 } },
    ],
  },
];

// ===== 回答 → 分身 の変換 =====

const BASE_STAT = 5; // 何も選ばなかったときの値
const MIN_STAT = 1;
const MAX_STAT = 10;

/** ステータスごとのタイプ名と口調 */
const TYPE_TABLE: Record<keyof Stats, { type: string; tone: string }> = {
  logic: { type: "論破王タイプ", tone: "冷静で理詰め。「つまり」「根拠は？」が口ぐせ。丁寧語。" },
  provoke: { type: "煽りの達人タイプ", tone: "挑発的でタメ口。相手の弱点をネチネチ突く。" },
  mental: { type: "鋼メンタルタイプ", tone: "何を言われても動じない。おおらかで余裕たっぷり。" },
  humor: { type: "お笑い芸人タイプ", tone: "ボケとツッコミを混ぜる関西弁風。笑いで流れを奪う。" },
};

const clamp = (n: number) => Math.min(MAX_STAT, Math.max(MIN_STAT, n));

/**
 * 回答（各質問で選んだ選択肢の番号の配列）から分身を作る。
 * 例：answers = [0, 2, 1, 3, 0]
 */
export function answersToAvatar(name: string, answers: number[]): Avatar {
  const stats: Stats = { logic: BASE_STAT, provoke: BASE_STAT, mental: BASE_STAT, humor: BASE_STAT };

  answers.forEach((choiceIndex, questionIndex) => {
    const effect = questions[questionIndex]?.choices[choiceIndex]?.effect ?? {};
    for (const key of Object.keys(effect) as (keyof Stats)[]) {
      stats[key] += effect[key] ?? 0;
    }
  });

  for (const key of Object.keys(stats) as (keyof Stats)[]) {
    stats[key] = clamp(stats[key]);
  }

  // いちばん高いステータスでタイプを決める（同点なら logic → provoke → mental → humor の順）
  const topKey = (Object.keys(stats) as (keyof Stats)[]).reduce((a, b) => (stats[b] > stats[a] ? b : a));

  return {
    name: name.trim() || "名無し",
    type: TYPE_TABLE[topKey].type,
    stats,
    tone: TYPE_TABLE[topKey].tone,
  };
}

/** 画面表示用のステータス名 */
export const STAT_LABELS: Record<keyof Stats, string> = {
  logic: "論理力",
  provoke: "煽り力",
  mental: "メンタル",
  humor: "ユーモア",
};
