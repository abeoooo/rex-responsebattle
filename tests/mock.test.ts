// このファイルは何をするか：
// lib/mock.ts（APIキーなしで使うダミーのレスバ）が、本物と同じ形になっているかを確かめるテスト。
// ダミーの形がずれると、USE_MOCK=true で作った画面が本番で動かなくなるので、ここで防ぐ。

import assert from "node:assert/strict";
import { test } from "node:test";
import { mockTurns } from "../lib/mock.ts";
import { ROUNDS } from "../lib/prompt.ts";

test("ダミー：発言の数が「往復数 × 2」と同じ", () => {
  assert.equal(mockTurns().length, ROUNDS * 2);
});

test("ダミー：プレイヤー1 → プレイヤー2 の順に交互に話す", () => {
  mockTurns().forEach((t, i) => {
    assert.equal(t.speaker, i % 2, `${i + 1}番目の発言の speaker が ${t.speaker} です（${i % 2} のはず）`);
  });
});

test("ダミー：発言に中身があり、採点は 0〜10 の整数", () => {
  mockTurns().forEach((t, i) => {
    assert.ok(t.text.trim() !== "", `${i + 1}番目の発言（text）が空です`);
    for (const [key, value] of Object.entries(t.scores)) {
      assert.ok(Number.isInteger(value) && value >= 0 && value <= 10, `${i + 1}番目の発言の ${key} が ${value} です（0〜10 のはず）`);
    }
  });
});
