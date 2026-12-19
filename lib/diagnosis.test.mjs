// このファイルは何をするか：
// 診断の採点ロジック（lib/diagnosis.ts）と質問データ（data/questions.ts）の単体テスト。`npm test` で実行する。
// Node.js に最初から入っているテスト機能（node:test）を使うので、追加のライブラリは不要。

import { test } from "node:test";
import assert from "node:assert/strict";
import { AXIS_KEYS, answersToAvatar, axisDetails, diagnose } from "./diagnosis.ts";
import { ANSWER_CHOICES, questions } from "../data/questions.ts";

// 選択肢の点数
const A = 3; // とてもそう思う
const B = 1; // ややそう思う
const C = -1; // あまり思わない
const D = -3; // 全然思わない

test("質問は14問：4つの軸が3問ずつ＋攻撃性1問＋打たれ強さ1問", () => {
  assert.equal(questions.length, 14);
  for (const axis of AXIS_KEYS) assert.equal(questions.filter((q) => q.target === axis).length, 3, axis);
  assert.equal(questions.filter((q) => q.target === "aggression").length, 1);
  assert.equal(questions.filter((q) => q.target === "resilience").length, 1);
});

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
    A, // 攻撃性 → 挑発的
    D, // 打たれ強さ → 繊細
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

test("攻撃性・打たれ強さ：とても → 挑発的/鉄メンタル、やや・あまり → 普通、全然 → 穏やか/繊細", () => {
  const withLast2 = (x, y) => diagnose([...Array(12).fill(B), x, y], questions);
  assert.equal(withLast2(A, A).aggression, "挑発的");
  assert.equal(withLast2(A, A).resilience, "鉄メンタル");
  assert.equal(withLast2(B, C).aggression, "普通");
  assert.equal(withLast2(B, C).resilience, "普通");
  assert.equal(withLast2(D, D).aggression, "穏やか");
  assert.equal(withLast2(D, D).resilience, "繊細");
});

test("キャラの型（S/N × T/F）の組み合わせ", () => {
  // S/N の3問と T/F の3問を全部同じ答えにして、どちらに寄るかを決める
  const archetypeOf = (sn, tf) => diagnose([B, B, B, sn, sn, sn, tf, tf, tf, B, B, B, B, B], questions).archetype;
  // S/N は「S寄りの質問1問・N寄りの質問2問」なので、全部「とても」なら N、全部「全然」なら S
  assert.equal(archetypeOf(D, A), "現実派"); // S T（T/F は「T寄り2問・F寄り1問」）
  assert.equal(archetypeOf(D, D), "人情派"); // S F
  assert.equal(archetypeOf(A, A), "理屈屋"); // N T
  assert.equal(archetypeOf(A, D), "理想家"); // N F
});

test("分身（Avatar）のステータスは 1〜10 に収まる", () => {
  for (const v of ANSWER_CHOICES.map((c) => c.value)) {
    const avatar = answersToAvatar(" テスト ", Array(14).fill(v), questions);
    assert.equal(avatar.name, "テスト");
    for (const s of Object.values(avatar.stats)) assert.ok(s >= 1 && s <= 10, String(s));
  }
});
