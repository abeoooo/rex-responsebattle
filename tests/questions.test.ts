// このファイルは何をするか：
// data/questions.ts（診断の質問と、回答 → 分身 の変換）が正しいかを確かめるテスト。
// 質問を書き換えたら `npm test` を実行する。書き間違いがあると、どの質問が原因か日本語で表示される。

import assert from "node:assert/strict";
import { test } from "node:test";
import { STAT_LABELS, answersToAvatar, questions } from "../data/questions.ts";
import type { Stats } from "@/types";

const STAT_KEYS = Object.keys(STAT_LABELS) as (keyof Stats)[]; // logic / provoke / mental / humor

/** 「そのステータスがいちばん上がる（下がる）選択肢」を全問で選んだときの回答を作る */
function answersFor(key: keyof Stats, direction: "max" | "min"): number[] {
  return questions.map((q) => {
    const values = q.choices.map((c) => c.effect[key] ?? 0);
    const target = direction === "max" ? Math.max(...values) : Math.min(...values);
    return values.indexOf(target);
  });
}

// ===== 質問データの書き間違いチェック =====

test("質問データ：質問が1問以上ある", () => {
  assert.ok(questions.length >= 1, "questions が空です。質問を1問以上入れてください");
});

test("質問データ：どの質問にも、質問文と2つ以上の選択肢がある", () => {
  questions.forEach((q, i) => {
    assert.ok(q.text.trim() !== "", `質問${i + 1} の質問文（text）が空です`);
    assert.ok(q.choices.length >= 2, `質問${i + 1}「${q.text}」の選択肢が2つ未満です`);
  });
});

test("質問データ：どの選択肢にも、文言（label）がある", () => {
  questions.forEach((q, i) => {
    q.choices.forEach((c, j) => {
      assert.ok(c.label.trim() !== "", `質問${i + 1}「${q.text}」の選択肢${j + 1} の文言（label）が空です`);
    });
  });
});

test("質問データ：effect に書けるのは logic / provoke / mental / humor の整数だけ", () => {
  questions.forEach((q, i) => {
    q.choices.forEach((c, j) => {
      const where = `質問${i + 1}「${q.text}」の選択肢${j + 1}「${c.label}」`;
      const entries = Object.entries(c.effect);
      assert.ok(entries.length >= 1, `${where} の effect が空です。どれかのステータスを増やしてください`);
      for (const [key, value] of entries) {
        assert.ok((STAT_KEYS as string[]).includes(key), `${where} に知らないステータス名「${key}」があります`);
        assert.ok(Number.isInteger(value), `${where} の ${key} が整数ではありません（${value}）`);
      }
    });
  });
});

// ===== 回答 → 分身 の変換 =====

test("変換：何も答えなければ、ステータスは全部5になる", () => {
  assert.deepEqual(answersToAvatar("たろう", []).stats, { logic: 5, provoke: 5, mental: 5, humor: 5 });
});

test("変換：選んだ選択肢の effect がステータスに足される", () => {
  const first = questions[0].choices[0];
  const avatar = answersToAvatar("たろう", [0]);
  for (const key of STAT_KEYS) {
    assert.equal(avatar.stats[key], Math.min(10, Math.max(1, 5 + (first.effect[key] ?? 0))), `${key} の値が違います`);
  }
});

test("変換：どんな答え方をしても、ステータスは 1〜10 に収まる", () => {
  for (const key of STAT_KEYS) {
    for (const direction of ["max", "min"] as const) {
      const { stats } = answersToAvatar("たろう", answersFor(key, direction));
      for (const k of STAT_KEYS) {
        assert.ok(stats[k] >= 1 && stats[k] <= 10, `${k} が ${stats[k]} になりました（1〜10 のはず）`);
      }
    }
  }
});

test("変換：4つのタイプすべてに、なれる答え方がある", () => {
  const reachable = new Set(STAT_KEYS.map((key) => answersToAvatar("たろう", answersFor(key, "max")).type));
  assert.equal(
    reachable.size,
    STAT_KEYS.length,
    `なれないタイプがあります。なれたタイプ: ${[...reachable].join("、")}。質問の effect が偏っていないか見直してください`,
  );
});

test("変換：存在しない選択肢の番号が来ても、エラーにならない", () => {
  assert.doesNotThrow(() => answersToAvatar("たろう", [99, -1, 5]));
});

test("変換：名前の前後の空白は消える。空なら「名無し」になる", () => {
  assert.equal(answersToAvatar("  たろう  ", []).name, "たろう");
  assert.equal(answersToAvatar("   ", []).name, "名無し");
});

test("変換：タイプ名と口調が必ず入る", () => {
  const avatar = answersToAvatar("たろう", answersFor("humor", "max"));
  assert.ok(avatar.type !== "" && avatar.tone !== "");
});
