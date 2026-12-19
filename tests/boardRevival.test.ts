// このファイルは何をするか：
// lib/boardRules.ts のうち、掘り起こし（止まった古いスレッドに、また書き込みが付く）・勢い・一覧の並べ方のテスト。

import assert from "node:assert/strict";
import { test } from "node:test";
import {
  FULL_POSTS,
  REVIVE_MAX_POSTS,
  REVIVE_MIN_IDLE,
  REVIVE_MIN_POSTS,
  lastAt,
  momentumOf,
  pickRevival,
  reviveBatchSize,
  sortThreads,
  type SharedThread,
} from "../lib/boardRules.ts";
import { buildContinuePrompt } from "../lib/threadRules.ts";

const NOW = Date.UTC(2026, 11, 19, 12, 0, 0);
const MIN = 60_000;

/** テスト用のスレッド。posts 件のレスが、lastMinutesAgo 分前までに付いている */
function thread(id: string, posts: number, lastMinutesAgo: number): SharedThread {
  const last = NOW - lastMinutesAgo * MIN;
  return {
    id,
    title: id,
    createdBy: 0,
    createdAt: last - posts * 1000,
    posts: Array.from({ length: posts }, (_, k) => ({ author: 0, text: "a", at: last - (posts - 1 - k) * 1000 })),
  };
}

test("最後のレスの時刻は、いちばん後ろのレスの時刻（レスが無ければ、立った時刻）", () => {
  const t = thread("a", 3, 5);
  assert.equal(lastAt(t), NOW - 5 * MIN);
  assert.equal(lastAt({ ...t, posts: [] }), t.createdAt);
});

test("掘り起こすのは、しばらく止まっていて、埋まっていないスレッドだけ", () => {
  const recent = thread("recent", 10, REVIVE_MIN_IDLE / MIN - 1); // まだ止まって間もない
  const full = thread("full", FULL_POSTS, 120); // 1000 まで埋まった
  const old = thread("old", 10, 120);
  for (let i = 0; i < 50; i++) assert.equal(pickRevival([recent, full, old], NOW, Math.random)?.id, "old");
  assert.equal(pickRevival([recent, full], NOW), null);
  assert.equal(pickRevival([], NOW), null);
});

test("レスが多かったスレッドほど、掘り起こされやすい", () => {
  const small = thread("small", 2, 60);
  const big = thread("big", 150, 60);
  let bigCount = 0;
  for (let i = 0; i < 2000; i++) if (pickRevival([small, big], NOW)?.id === "big") bigCount++;
  assert.ok(bigCount > 1400, `big が選ばれた回数：${bigCount}`);
});

test("掘り起こしで付くレスの数は、決めた範囲で、1000 を超えない", () => {
  for (let i = 0; i < 100; i++) {
    const n = reviveBatchSize(thread("a", 10, 60));
    assert.ok(n >= REVIVE_MIN_POSTS && n <= REVIVE_MAX_POSTS);
  }
  assert.equal(reviveBatchSize(thread("b", FULL_POSTS - 1, 60), () => 0.99), 1);
});

test("勢いは1日あたりのレスの数。立ったばかりでも1時間より短くは数えない", () => {
  assert.equal(momentumOf(24, NOW - 24 * 60 * MIN, NOW), 24); // 1日で24件
  assert.equal(momentumOf(10, NOW - 5 * MIN, NOW), 240); // 5分で10件 → 1時間で10件として数える
  assert.equal(momentumOf(0, NOW, NOW), 0);
});

test("一覧の並べ方：更新順・新スレ順・勢い順・レス数順", () => {
  const rows = [
    { id: "a", createdAt: 1, updatedAt: 30, momentum: 5, shown: [1, 2] },
    { id: "b", createdAt: 3, updatedAt: 10, momentum: 50, shown: [1] },
    { id: "c", createdAt: 2, updatedAt: 20, momentum: 1, shown: [1, 2, 3] },
  ];
  const ids = (sort: Parameters<typeof sortThreads>[1]) => sortThreads(rows, sort).map((r) => r.id).join("");
  assert.equal(ids("updated"), "acb");
  assert.equal(ids("created"), "bca");
  assert.equal(ids("momentum"), "bac");
  assert.equal(ids("posts"), "cab");
  assert.equal(rows[0].id, "a", "もとの配列は変えない");
});

test("掘り起こしの指示文には、止まっていた時間と「久しぶりに来た人」が入る", () => {
  const posts = thread("a", 3, 60).posts;
  const residents = [{ name: "名無し", type: "INTJ" }];
  const revive = buildContinuePrompt(residents, "スレ", posts, 3, "normal", "雑談", 180);
  assert.ok(revive.includes("3時間ぶりの書き込み"));
  assert.ok(revive.includes("久しぶりに来た人"));
  assert.ok(buildContinuePrompt(residents, "スレ", posts, 3, "normal", "雑談", 45).includes("45分ぶり"));
  assert.ok(!buildContinuePrompt(residents, "スレ", posts, 3, "normal").includes("ぶりの書き込み"), "ふつうの続きには入れない");
});
