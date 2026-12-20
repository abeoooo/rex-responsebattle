// このファイルは何をするか：
// lib/summary.ts（レスバの要約：200〜300字）が、決めた長さと形になっているかを確かめるテスト。
// AI の返事の取り出し（parseSummary）と、USE_MOCK=true のダミーの要約（dataSummary）の両方を見る。

import assert from "node:assert/strict";
import { test } from "node:test";
import { mockTurns } from "../lib/mock.ts";
import { SUMMARY_MAX, SUMMARY_MIN, buildSummaryPrompt, dataSummary, parseSummary } from "../lib/summary.ts";
import type { Avatar, Battle, PlayerIndex } from "../types/index.ts";

const NAMES = ["たけのこ派", "きのこ派", "中立の人", "ポッキー派"];

/** 人数ぶんのダミーのレスバ（mockTurns の発言に、ダメージ0を足す） */
function dummyBattle(count: number): Battle {
  const avatars = Array.from({ length: count }, (_, i) => ({ name: NAMES[i], type: "テスト" }) as unknown as Avatar);
  const turns = mockTurns(count).map((t) => ({ ...t, damage: 3, speaker: t.speaker as PlayerIndex }));
  return { avatars, turns, winner: 0 };
}

test("要約の指示文：参加者と発言が入り、勝ち負けの話は入らない", () => {
  const prompt = buildSummaryPrompt(dummyBattle(2));
  assert.ok(prompt.includes(NAMES[0]));
  assert.ok(prompt.includes(NAMES[1]));
  assert.ok(!prompt.includes("勝者"));
  assert.ok(prompt.includes(`${SUMMARY_MIN}字以上${SUMMARY_MAX}字以内`));
});

test("AI の返事：200字ちょうどから300字の要約は、そのまま取り出す", () => {
  const text = "あ".repeat(SUMMARY_MIN);
  assert.equal(parseSummary(`{"summary": "${text}"}`), text);
});

test("AI の返事：前後に説明文があっても、要約の部分だけを取り出す", () => {
  const text = "あ".repeat(220);
  assert.equal(parseSummary(`はい、できました。\n{"summary": "${text}"}\n以上です。`), text);
});

test("AI の返事：200字より短いときは null（作り直す合図）", () => {
  assert.equal(parseSummary(`{"summary": "${"あ".repeat(SUMMARY_MIN - 1)}"}`), null);
});

test("AI の返事：壊れたJSONや summary のないものは null", () => {
  assert.equal(parseSummary("これはJSONではありません"), null);
  assert.equal(parseSummary(`{"summary": 123}`), null);
  assert.equal(parseSummary(`{"text": "${"あ".repeat(250)}"}`), null);
});

test("AI の返事：300字を超えるときは、300字以内で文の区切り（。）で切る", () => {
  const text = `${"あ".repeat(250)}。${"い".repeat(100)}`;
  const fitted = parseSummary(`{"summary": "${text}"}`);
  assert.ok(fitted);
  assert.ok(fitted.length <= SUMMARY_MAX);
  assert.ok(fitted.endsWith("。"));
});

test("発言がとても短くても、発言データから作る要約は200字以上になる", () => {
  const battle = dummyBattle(2);
  const short = { ...battle, turns: battle.turns.map((t) => ({ ...t, text: "はい" })) };
  const summary = dataSummary(short);
  assert.ok(summary.length >= SUMMARY_MIN, `要約が ${summary.length} 字しかありません`);
  assert.ok(summary.length <= SUMMARY_MAX, `要約が ${summary.length} 字あります`);
});

for (const count of [2, 3, 4]) {
  test(`ダミーの要約（${count}人）：200〜300字の範囲に入る`, () => {
    const summary = dataSummary(dummyBattle(count));
    assert.ok(summary.length >= SUMMARY_MIN, `ダミーの要約が ${summary.length} 字しかありません`);
    assert.ok(summary.length <= SUMMARY_MAX, `ダミーの要約が ${summary.length} 字あります`);
  });
}

test("発言データの要約：ダメージが数でない（壊れたデータ）ときも、落ちずに200〜300字で返す", () => {
  const battle = dummyBattle(2);
  battle.turns = battle.turns.map((t) => ({ ...t, damage: Number.NaN }));
  const text = dataSummary(battle);
  assert.ok(text.length >= SUMMARY_MIN && text.length <= SUMMARY_MAX);
  assert.match(text, /同じくらいの勢い/);
});
