// このファイルは何をするか：
// lib/diagnosis.ts（診断の採点・キャラ生成・回答 → 分身 の変換）が正しく動くかを確かめるテスト。
// 採点のルールを変えたら `npm test` を実行する。

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ARCHETYPES,
  AXIS_KEYS,
  RESILIENCE_DESCRIPTIONS,
  answersToAvatar,
  axisDetails,
  calcScores,
  diagnose,
  isAllSameAnswer,
  traitRatio,
} from "../lib/diagnosis.ts";
import { ANSWER_CHOICES, questions } from "../data/questions.ts";

// 選択肢の点数
const A = 3; // とてもそう思う
const B = 1; // ややそう思う
const C = -1; // あまり思わない
const D = -3; // 全然思わない

test("どう答えても、どの軸もスコアが 0 にならない（どっちつかずの X が出ない）", () => {
  const values = ANSWER_CHOICES.map((c) => c.value);
  // 1つの軸の3問について、4択 × 4択 × 4択 = 64 通りを全部試す
  for (const axis of AXIS_KEYS) {
    const indexes = questions.flatMap((q, i) => (q.target === axis ? [i] : []));
    for (const a of values) for (const b of values) for (const c of values) {
      const answers = Array(questions.length).fill(B);
      [answers[indexes[0]], answers[indexes[1]], answers[indexes[2]]] = [a, b, c];
      const result = diagnose(answers, questions);
      assert.notEqual(result.scores[axis], 0, `${axis}: ${a}, ${b}, ${c}`);
      assert.match(result.type, /^[EI][SN][TF][JP]$/);
    }
  }
});

test("記入例: INTJ／理屈屋／挑発的／繊細", () => {
  const answers = [
    D, A, C, // E/I → -3 -3 -1 = -7（I・強い）
    B, A, B, // S/N → +1 -3 -1 = -3（N・控えめ）
    A, D, B, // T/F → +3 +3 +1 = +7（T・強い）
    B, B, C, // J/P → +1 -1 +1 = +1（J・控えめ）
    A, D, A, B, // 攻撃性 → +3 +3 +3 -1 = +8（寄り具合 8/12 → 挑発的）
    D, A, C, B, // 打たれ強さ → -3 -3 -1 -1 = -8（寄り具合 -8/12 → 繊細）
  ];
  const result = diagnose(answers, questions);
  assert.deepEqual(result.scores, { EI: -7, SN: -3, TF: 7, JP: 1 });
  assert.equal(result.type, "INTJ");
  assert.equal(result.archetype, "理屈屋");
  assert.equal(result.aggression, "挑発的");
  assert.equal(result.resilience, "繊細");
  // |スコア| の大きい順：I(7) → T(7) → N(3) → J(1)
  assert.deepEqual(result.fightingStyle, [
    "一撃で刺す。返信は遅いが短く、核心を突く",
    "論理で詰める。矛盾を指摘し、根拠を求める",
    "視点をずらす。たとえ話や「そもそも論」で攻める",
    "結論を急ぐ。論点を固定して決着をつけにいく",
  ]);
  assert.deepEqual(result.weaknesses, [
    "手数で押されると返信が追いつかない",
    "感情論を切り捨てて、観客を敵に回す",
    "具体的な根拠を求められると弱い",
    "想定外の論点を出されると焦る",
  ]);
  // |スコア| が 5 以上の軸だけ「強い」
  assert.deepEqual(
    axisDetails(result.scores).map((d) => d.strength),
    ["強い", "強い", "控えめ", "控えめ"],
  );
});

// 攻撃性・打たれ強さの4問に、「挑発的／鉄メンタル」寄りの点数（向きを考えた点数）で答えた回答を作る
const withTraits = (aggr: number[], resil: number[]) => {
  const answers = Array(questions.length).fill(B);
  const fill = (target: "aggression" | "resilience", points: number[]) => {
    questions.forEach((q, i) => {
      if (q.target === target) answers[i] = points.shift()! * q.direction; // direction が -1 の質問は、逆に答える
    });
  };
  fill("aggression", [...aggr]);
  fill("resilience", [...resil]);
  return answers;
};

test("攻撃性・打たれ強さ：4問の合計で決まる（寄り具合 0.5 以上 → 挑発的/鉄メンタル、-0.5 以下 → 穏やか/繊細）", () => {
  const result = (aggr: number[], resil: number[]) => diagnose(withTraits(aggr, resil), questions);
  assert.equal(result([A, A, A, A], [A, A, A, A]).aggression, "挑発的");
  assert.equal(result([A, A, A, A], [A, A, A, A]).resilience, "鉄メンタル");
  assert.equal(result([A, A, B, C], [A, A, B, C]).aggression, "挑発的"); // 合計 +6 → 6/12 = 0.5
  assert.equal(result([A, B, B, C], [A, B, B, C]).aggression, "普通"); // 合計 +4 → 0.33
  assert.equal(result([A, B, B, C], [A, B, B, C]).resilience, "普通");
  assert.equal(result([D, D, C, B], [D, D, C, B]).aggression, "穏やか"); // 合計 -6
  assert.equal(result([D, D, C, B], [D, D, C, B]).resilience, "繊細");
});

test("攻撃性・打たれ強さ：逆の向きの質問（direction: -1）は、点数を逆にして数える", () => {
  // 全部「とてもそう思う」と答えると、向きが逆の質問で打ち消し合って、寄り具合は 0（普通）
  const all = Array(questions.length).fill(A);
  assert.equal(traitRatio("aggression", all, questions), 0);
  assert.equal(diagnose(all, questions).aggression, "普通");
  assert.equal(traitRatio("resilience", withTraits([A, A, A, A], [D, D, D, D]), questions), -1);
});

test("煽り力・メンタルは、攻撃性・打たれ強さの寄り具合に合わせて 1〜9 で細かく変わる", () => {
  const stats = (aggr: number[], resil: number[]) => answersToAvatar("テスト", withTraits(aggr, resil), questions).stats;
  assert.equal(stats([A, A, A, A], [A, A, A, A]).provoke, 9);
  assert.equal(stats([D, D, D, D], [D, D, D, D]).mental, 1);
  // 「挑発的」の中でも、強く答えた人ほど煽り力が高い
  assert.ok(stats([A, A, A, A], [B, B, B, B]).provoke > stats([A, A, B, C], [B, B, B, B]).provoke);
  assert.ok(stats([B, B, B, B], [A, A, A, A]).mental > stats([B, B, B, B], [A, A, B, C]).mental);
});

test("キャラの型（S/N × T/F）の組み合わせ", () => {
  // S/N の3問と T/F の3問を全部同じ答えにして、どちらに寄るかを決める
  const archetypeOf = (sn: number, tf: number) =>
    diagnose(questions.map((q) => (q.target === "SN" ? sn : q.target === "TF" ? tf : B)), questions).archetype;
  // S/N は「S寄りの質問1問・N寄りの質問2問」なので、全部「とても」なら N、全部「全然」なら S
  assert.equal(archetypeOf(D, A), "現実派"); // S T（T/F は「T寄り2問・F寄り1問」）
  assert.equal(archetypeOf(D, D), "人情派"); // S F
  assert.equal(archetypeOf(A, A), "理屈屋"); // N T
  assert.equal(archetypeOf(A, D), "理想家"); // N F
});

test("分身（Avatar）のステータスは 1〜10 に収まる", () => {
  for (const v of ANSWER_CHOICES.map((c) => c.value)) {
    const avatar = answersToAvatar(" テスト ", Array(questions.length).fill(v), questions);
    assert.equal(avatar.name, "テスト");
    for (const s of Object.values(avatar.stats) as number[]) assert.ok(s >= 1 && s <= 10, String(s));
  }
});

test("人情派：レスバの AI には言い合い方（battle）を渡し、画面に出す短い説明は変えない", () => {
  // S・F 寄りに強く答えた人 = 人情派
  const sign: Record<string, number> = { EI: -1, SN: 1, TF: -1, JP: 1, aggression: -1, resilience: -1 };
  const avatar = answersToAvatar("x", questions.map((q) => 3 * (sign[q.target] ?? 1) * q.direction), questions);
  assert.equal(avatar.type, "人情派タイプ");
  assert.ok(avatar.tone.includes(ARCHETYPES.SF.battle!), "口調に人情派の言い合い方が入っていません");
  assert.equal(ARCHETYPES.SF.description, "親しみやすく、多数派を味方にする");
  assert.ok(!/レスバ|言い方きつく/.test(ARCHETYPES.SF.description), "画面に出す説明に、レスバのことが入っています");
});

test("口調の説明は、どんな答え方でも300文字以内（部屋に参加するときのチェックを通る）", () => {
  const values = [-3, -1, 1, 3];
  for (const v1 of values) for (const v2 of values) for (const v3 of values) {
    const answers = questions.map((_, i) => [v1, v2, v3][i % 3]);
    const avatar = answersToAvatar("x", answers, questions);
    assert.ok(avatar.tone.length <= 300, `口調の説明が ${avatar.tone.length} 文字あります`);
  }
});

test("打たれ強さ「繊細」：動揺はするが、逃げて終わらない（レスバの AI が撤退させないように）", () => {
  assert.ok(!RESILIENCE_DESCRIPTIONS.繊細.includes("撤退"));
  assert.match(RESILIENCE_DESCRIPTIONS.繊細, /言い返すのはやめない/);
});

test("かたより直し：「そう思う」寄りに答えがちな人の分を差し引く（それだけで ENTP に寄らない）", () => {
  // 軸の質問は全部「ややそう思う」、ほかの8問は全部「とてもそう思う」と答えた人。
  // 足しただけだと、どの軸も 2対1 の多いほう（E・N・T・P）に +1 ずつ寄る。
  // でも、この人は何にでも「そう思う」と答えているだけ（平均 +1.8）なので、差し引くと逆の文字になる
  const answers = questions.map((q) => (q.target === "aggression" || q.target === "resilience" ? A : B));
  assert.deepEqual(calcScores(answers, questions), { EI: -1, SN: 1, TF: -1, JP: 1 });
});

test("かたより直し：はっきり答えた人のタイプは変わらない。スコアはいつも -9〜+9 の奇数", () => {
  // E・S・T・J に全部「とても」寄りで答えた人
  const strong = questions.map((q) => 3 * q.direction);
  assert.deepEqual(calcScores(strong, questions), { EI: 9, SN: 9, TF: 9, JP: 9 });
  // でたらめな答えを何通りか試して、どれも奇数で範囲に収まることを確かめる
  const values = [A, B, C, D];
  for (let seed = 0; seed < 200; seed++) {
    const answers = questions.map((_, i) => values[(seed * 7 + i * (seed % 5) + i * i) % 4]);
    for (const score of Object.values(calcScores(answers, questions))) {
      assert.ok(Math.abs(score) % 2 === 1 && Math.abs(score) <= 9, `スコアが ${score} になりました`);
    }
  }
});

test("全部同じ答えかどうかを見分ける（診断画面で「もう一度答える？」と聞くため）", () => {
  assert.equal(isAllSameAnswer(Array(questions.length).fill(A)), true);
  assert.equal(isAllSameAnswer(Array(questions.length).fill(D)), true);
  assert.equal(isAllSameAnswer([...Array(questions.length - 1).fill(A), B]), false);
  assert.equal(isAllSameAnswer([]), false);
});
