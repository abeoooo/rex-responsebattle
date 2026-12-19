// このファイルは何をするか：
// data/questions.ts（診断の質問と選択肢）に書き間違いがないかを確かめるテスト。
// 質問を書き換えたら `npm test` を実行する。書き間違いがあると、どの質問が原因か日本語で表示される。
// 採点のルール（lib/diagnosis.ts）のテストは tests/diagnosis.test.ts にある。

import assert from "node:assert/strict";
import { test } from "node:test";
import { ANSWER_CHOICES, questions } from "../data/questions.ts";
import { AXIS_KEYS } from "../lib/diagnosis.ts";

// ===== 質問データの書き間違いチェック =====

test("質問データ：質問は20問（4つの軸が3問ずつ＋攻撃性4問＋打たれ強さ4問）", () => {
  assert.equal(questions.length, 20, `質問が ${questions.length} 問になっています。20問にしてください`);
  for (const axis of AXIS_KEYS) {
    const count = questions.filter((q) => q.target === axis).length;
    assert.equal(count, 3, `${axis} の質問が ${count} 問です。どっちつかずが出ないよう、3問にしてください`);
  }
  for (const target of ["aggression", "resilience"] as const) {
    const count = questions.filter((q) => q.target === target).length;
    assert.equal(count, 4, `${target} の質問が ${count} 問です。4問にしてください`);
  }
});

test("質問データ：攻撃性・打たれ強さにも、「そう思う」が逆の向きの質問がある（なんでも「そう思う」と答える人でも偏りにくくするため）", () => {
  for (const target of ["aggression", "resilience"] as const) {
    const directions = questions.filter((q) => q.target === target).map((q) => q.direction);
    assert.ok(
      directions.includes(1) && directions.includes(-1),
      `${target} の質問が片方の向きだけになっています。direction を見直してください`,
    );
  }
});

test("質問データ：どの質問にも質問文があり、direction は 1 か -1", () => {
  questions.forEach((q, i) => {
    assert.ok(q.text.trim() !== "", `質問${i + 1} の質問文（text）が空です`);
    assert.ok(q.direction === 1 || q.direction === -1, `質問${i + 1}「${q.text}」の direction が 1 か -1 ではありません`);
  });
});

test("質問データ：どの軸にも、前の文字（E/S/T/J）寄りと後ろの文字（I/N/F/P）寄りの質問が両方ある", () => {
  for (const axis of AXIS_KEYS) {
    const directions = questions.filter((q) => q.target === axis).map((q) => q.direction);
    assert.ok(
      directions.includes(1) && directions.includes(-1),
      `${axis} の質問が片方の向きだけになっています。direction を見直してください`,
    );
  }
});

test("質問データ：選択肢は4つで、点数はすべて奇数（どっちつかずが出ないため）", () => {
  assert.equal(ANSWER_CHOICES.length, 4, "選択肢は4つにしてください");
  for (const c of ANSWER_CHOICES) {
    assert.ok(c.label.trim() !== "", "選択肢の文言（label）が空です");
    assert.ok(Math.abs(c.value) % 2 === 1, `選択肢「${c.label}」の点数 ${c.value} が奇数ではありません`);
  }
});
