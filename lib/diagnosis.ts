// このファイルは何をするか：
// 診断（20問）の「採点」と「キャラ生成」のルール、そして「診断結果 → 分身（Avatar）」の変換を置く。
// 画面からは切り離してあり、単体テスト（tests/diagnosis.test.ts）もできる。
// 回答の配列 → 4つの軸のスコア → レスバ用のキャラ（Profile）→ バトル用の分身（Avatar）。
//
// ※ テストから Node で直接読み込むので、このファイルでは「型の import（import type）」以外の import をしないこと。
//   質問データ（data/questions.ts）は import せず、引数で受け取る。

import type { Aggression, Avatar, AxisScores, Profile, Resilience, Stats } from "@/types";

/**
 * 1問の回答の点数。とてもそう思う = +3 / ややそう思う = +1 / あまり思わない = -1 / 全然思わない = -3
 * 全部「奇数」にしているのがポイント。1つの軸は3問なので、奇数を3つ足すと必ず奇数になり、
 * 合計が 0（どっちつかず）になることがない。
 */
export type AnswerValue = 3 | 1 | -1 | -3;

/** 4つの軸の名前 */
export type AxisKey = keyof AxisScores;

/** 質問が何を測るか。4つの軸のどれか、または攻撃性・打たれ強さ */
export type QuestionTarget = AxisKey | "aggression" | "resilience";

/** 質問1つ分のデータ */
export type Question = {
  text: string; // 質問文
  target: QuestionTarget; // 何を測る質問か
  // 「そう思う」と答えたとき、軸のどちらの文字に寄るか。
  // 1 = 前の文字（E/S/T/J）、-1 = 後ろの文字（I/N/F/P）。攻撃性・打たれ強さの質問は 1
  direction: 1 | -1;
};

/** 軸の表示順（同点のときもこの順に並べる） */
export const AXIS_KEYS: AxisKey[] = ["EI", "SN", "TF", "JP"];

/** 1つの軸の最大スコア（3問 × 3点） */
export const MAX_AXIS_SCORE = 9;

/** 軸の強さ。|スコア| が 5 以上 → 強い、それより下 → 控えめ */
export type Strength = "強い" | "控えめ";
const STRONG_THRESHOLD = 5;

type AxisRule = {
  letters: [string, string]; // [スコアがプラスのときの文字, マイナスのときの文字]
  plus: { style: string; weakness: string }; // 前の文字（E/S/T/J）の戦い方と弱点
  minus: { style: string; weakness: string }; // 後ろの文字（I/N/F/P）の戦い方と弱点
};

/** 軸ごとの文字・戦い方・弱点（仕様書 2-1） */
export const AXIS_RULES: Record<AxisKey, AxisRule> = {
  EI: {
    letters: ["E", "I"],
    plus: {
      style: "手数で押す。返信が速くて文が長く、周りを巻き込む",
      weakness: "勢いで書いて、自分の過去の発言と矛盾する",
    },
    minus: {
      style: "一撃で刺す。返信は遅いが短く、核心を突く",
      weakness: "手数で押されると返信が追いつかない",
    },
  },
  SN: {
    letters: ["S", "N"],
    plus: {
      style: "証拠で殴る。具体例、数字、経験談を出す",
      weakness: "前例のない話やたとえ話に対応しにくい",
    },
    minus: {
      style: "視点をずらす。たとえ話や「そもそも論」で攻める",
      weakness: "具体的な根拠を求められると弱い",
    },
  },
  TF: {
    letters: ["T", "F"],
    plus: {
      style: "論理で詰める。矛盾を指摘し、根拠を求める",
      weakness: "感情論を切り捨てて、観客を敵に回す",
    },
    minus: {
      style: "共感で揺さぶる。人への影響を訴えて味方を集める",
      weakness: "理詰めにされると話をそらす",
    },
  },
  JP: {
    letters: ["J", "P"],
    plus: {
      style: "結論を急ぐ。論点を固定して決着をつけにいく",
      weakness: "想定外の論点を出されると焦る",
    },
    minus: {
      style: "話をそらす。話題を広げ、のらりくらりとかわす",
      weakness: "結論を迫られると弱い",
    },
  },
};

/**
 * キャラの型（仕様書 2-2）。キーは「S/N の文字 + T/F の文字」。
 * description は結果画面・待機画面に出す短い説明（レスバのことは書かない）。
 * battle はレスバの AI にだけ渡す、その型の言い合い方（無ければ description を使う）。
 */
export type Archetype = { name: string; description: string; battle?: string };
export const ARCHETYPES: Record<string, Archetype> = {
  NT: { name: "理屈屋", description: "冷静で、やや上から目線" },
  NF: { name: "理想家", description: "熱く、価値観で語る" },
  ST: { name: "現実派", description: "ドライで、データ重視" },
  SF: {
    name: "人情派",
    description: "親しみやすく、多数派を味方にする",
    // 「親しみやすい」だけだと、AI が言い返せない人に書いてしまうので、人情派なりの戦い方を書く
    battle: "親しみやすいが、引かない。周りを味方につけ、相手の言い方の冷たさや人の気持ちを無視したところを突く（「言い方きつくない？」など）。身近な体験や家族の話で返す",
  },
};

/** 攻撃性の説明（仕様書 2-3） */
export const AGGRESSION_DESCRIPTIONS: Record<Aggression, string> = {
  挑発的: "強い言葉で煽る（人格攻撃はしない）",
  普通: "必要なときだけ強く出る",
  穏やか: "相手を立てながら、丁寧に反論する",
};

/** 打たれ強さの説明（仕様書 2-4） */
export const RESILIENCE_DESCRIPTIONS: Record<Resilience, string> = {
  鉄メンタル: "劣勢でも引かず、最後まで粘る",
  普通: "ある程度は持ちこたえる",
  // 「撤退する」と書くと、AI が逃げて終わる人に書いてしまうので、言い返すのはやめないことにする
  繊細: "痛いところを突かれると動揺して語気が乱れるが、言い返すのはやめない（別の角度から返す）",
};

// ===== 採点 =====

/**
 * 回答から4つの軸のスコア（-9〜+9、必ず奇数）を出す。answers[i] が questions[i] の回答。
 *
 * そのまま足すだけだと、タイプがかたよる。1つの軸は3問なので、「そう思う」で寄る向きが 2対1 になり、
 * なんでも「そう思う」と答えがちな人は、それだけで E・N・T・P（ENTP）に寄ってしまうため。
 * そこで、その人の「そう思う」寄りのくせ（全部の回答の平均）を出して、くせの分を各軸から差し引く。
 *   例：全部の平均が +1（ややそう思う寄り）の人は、E/I の軸で E に 1点ぶん得をしているので、1点引く。
 * 差し引いたあとは、いちばん近い奇数にする（スコアが 0 = どっちつかず、にならないように）。
 */
export function calcScores(answers: number[], questions: Question[]): AxisScores {
  // 足しただけのスコア（必ず奇数）と、その軸の「そう思う」で寄る向きの合計（3問なら +1 か -1）
  const raw: AxisScores = { EI: 0, SN: 0, TF: 0, JP: 0 };
  const lean: AxisScores = { EI: 0, SN: 0, TF: 0, JP: 0 };
  questions.forEach((q, i) => {
    if (q.target === "aggression" || q.target === "resilience") return;
    raw[q.target] += (answers[i] ?? 0) * q.direction;
    lean[q.target] += q.direction;
  });
  // 「そう思う」寄りのくせ：全部の回答の合計（平均は、これを質問の数で割ったもの）。小数の誤差を避けるため、割らずに持つ
  const total = questions.reduce((sum, _, i) => sum + (answers[i] ?? 0), 0);
  const count = Math.max(1, questions.length);

  const scores: AxisScores = { EI: 0, SN: 0, TF: 0, JP: 0 };
  for (const axis of AXIS_KEYS) {
    const adjusted = (raw[axis] * count - total * lean[axis]) / count; // くせの分を差し引いたスコア
    // ちょうど 0 になったとき（全部同じ答えのときなど）は、足しただけのスコアの向きにする
    const sign = adjusted !== 0 ? Math.sign(adjusted) : Math.sign(raw[axis]) || 1;
    const nearestOdd = 2 * Math.round((Math.abs(adjusted) - 1) / 2) + 1; // いちばん近い奇数（1・3・5・7・9）
    scores[axis] = sign * Math.min(MAX_AXIS_SCORE, nearestOdd);
  }
  return scores;
}

/**
 * 全部の質問に、同じ答えを選んだか（「とてもそう思う」を押し続けた、など）。
 * 同じ答えばかりだと、どの軸も決め手がなく、必ず同じタイプになる。診断画面で「もう一度答える？」と聞くのに使う
 */
export function isAllSameAnswer(answers: number[]): boolean {
  return answers.length > 1 && answers.every((a) => a === answers[0]);
}

/** 攻撃性・打たれ強さの質問の回答（その質問が無ければ 0）を取り出す */
/**
 * 攻撃性・打たれ強さの「寄り具合」。その質問（4問）の点数を合計して、-1〜+1 に直す。
 * +1 = 全部「挑発的／鉄メンタル」寄りに強く答えた、-1 = 全部「穏やか／繊細」寄りに強く答えた。
 */
export function traitRatio(target: "aggression" | "resilience", answers: number[], questions: Question[]): number {
  let sum = 0;
  let max = 0;
  questions.forEach((q, i) => {
    if (q.target !== target) return;
    sum += (answers[i] ?? 0) * q.direction;
    max += 3; // 1問あたりの最大の点数
  });
  return max === 0 ? 0 : sum / max;
}

/** 寄り具合（-1〜+1）がこれ以上なら「挑発的／鉄メンタル」、これ以下（のマイナス）なら「穏やか／繊細」 */
const TRAIT_THRESHOLD = 0.5;

/** 軸の文字。プラス → 前の文字（E/S/T/J）、マイナス → 後ろの文字（I/N/F/P） */
export function axisLetter(axis: AxisKey, score: number): string {
  return score > 0 ? AXIS_RULES[axis].letters[0] : AXIS_RULES[axis].letters[1];
}

/** 軸の強さ */
export function strengthOf(score: number): Strength {
  return Math.abs(score) >= STRONG_THRESHOLD ? "強い" : "控えめ";
}

/** タイプ（4文字）。例: "INTJ" */
export function typeOf(scores: AxisScores): string {
  return AXIS_KEYS.map((axis) => axisLetter(axis, scores[axis])).join("");
}

/** 攻撃性。寄り具合（-1〜+1）が 0.5 以上 → 挑発的、-0.5 以下 → 穏やか、その間 → 普通 */
export function aggressionOf(ratio: number): Aggression {
  if (ratio >= TRAIT_THRESHOLD) return "挑発的";
  if (ratio <= -TRAIT_THRESHOLD) return "穏やか";
  return "普通";
}

/** 打たれ強さ。寄り具合（-1〜+1）が 0.5 以上 → 鉄メンタル、-0.5 以下 → 繊細、その間 → 普通 */
export function resilienceOf(ratio: number): Resilience {
  if (ratio >= TRAIT_THRESHOLD) return "鉄メンタル";
  if (ratio <= -TRAIT_THRESHOLD) return "繊細";
  return "普通";
}

/** キャラの型（S/N × T/F） */
export function archetypeOf(scores: AxisScores): Archetype {
  return ARCHETYPES[axisLetter("SN", scores.SN) + axisLetter("TF", scores.TF)];
}

/** 1つの軸の診断結果（結果画面の表示用） */
export type AxisDetail = {
  axis: AxisKey;
  score: number;
  letter: string; // E / I など
  strength: Strength;
  style: string; // 戦い方
  weakness: string; // 弱点
};

/** 4つの軸の結果を、|スコア| の大きい順に並べて返す（同点なら E/I → S/N → T/F → J/P の順） */
export function axisDetails(scores: AxisScores): AxisDetail[] {
  return AXIS_KEYS.map((axis) => {
    const score = scores[axis];
    const text = score > 0 ? AXIS_RULES[axis].plus : AXIS_RULES[axis].minus;
    return { axis, score, letter: axisLetter(axis, score), strength: strengthOf(score), ...text };
  }).sort((a, b) => Math.abs(b.score) - Math.abs(a.score)); // sort は同点の順番を保つ
}

/** 回答 → 診断結果（仕様書 2-5 の形。名前は Avatar 側に持つ） */
export function diagnose(answers: number[], questions: Question[]): Profile {
  const scores = calcScores(answers, questions);
  const details = axisDetails(scores);
  return {
    type: typeOf(scores),
    scores,
    archetype: archetypeOf(scores).name,
    aggression: aggressionOf(traitRatio("aggression", answers, questions)),
    resilience: resilienceOf(traitRatio("resilience", answers, questions)),
    fightingStyle: details.map((d) => d.style),
    weaknesses: details.map((d) => d.weakness),
  };
}

// ===== 診断結果 → 分身（Avatar） =====
// バトル（lib/battle.ts）は stats を使ってダメージを計算するので、診断結果から 1〜10 に変換する。

const clamp = (n: number) => Math.min(10, Math.max(1, Math.round(n)));

// 攻撃性・打たれ強さは4問ずつあるので、3段階（挑発的／普通／穏やか）ではなく、寄り具合をそのまま細かく使う
function profileToStats(p: Profile, traits: { aggression: number; resilience: number }): Stats {
  return {
    logic: clamp(5 + (p.scores.TF / MAX_AXIS_SCORE) * 4), // T（論理）寄りほど高い（1〜9）
    provoke: clamp(5 + traits.aggression * 4), // 挑発的ほど高い（1〜9）
    mental: clamp(5 + traits.resilience * 4), // 鉄メンタルほど高い（1〜9）
    humor: clamp(5 - ((p.scores.SN + p.scores.JP) / (MAX_AXIS_SCORE * 2)) * 4), // N・P 寄りほど高い（1〜9）
  };
}

/** LLM に渡す「口調」の説明を、診断結果から作る（lib/prompt.ts が、診断から作った口調かどうかを見分けるのにも使う） */
export function profileToTone(p: Profile): string {
  const archetype = archetypeOf(p.scores);
  return [
    `${archetype.name}：${archetype.battle ?? archetype.description}`,
    `攻撃性は${p.aggression}（${AGGRESSION_DESCRIPTIONS[p.aggression]}）`,
    `打たれ強さは${p.resilience}（${RESILIENCE_DESCRIPTIONS[p.resilience]}）`,
    `得意な戦い方：${p.fightingStyle.slice(0, 2).join("／")}`,
    `弱点：${p.weaknesses[0]}`,
  ].join("。");
}

/** 名前と回答から分身を作る。questions には data/questions.ts の questions を渡す */
export function answersToAvatar(name: string, answers: number[], questions: Question[]): Avatar {
  const profile = diagnose(answers, questions);
  return {
    name: name.trim() || "名無し",
    type: `${profile.archetype}タイプ`,
    stats: profileToStats(profile, {
      aggression: traitRatio("aggression", answers, questions),
      resilience: traitRatio("resilience", answers, questions),
    }),
    tone: profileToTone(profile),
    profile,
  };
}
