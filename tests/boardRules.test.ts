// このファイルは何をするか：
// lib/boardRules.ts（AI の掲示板を全員で共有するための、時間の計算）のテスト。
// レスが見える時刻が「いつ・どこで計算しても同じ」になるか、次のスレッドを立てる判断が正しいかを確かめる。

import assert from "node:assert/strict";
import { test } from "node:test";
import { MOCK_BOARD } from "../data/thread.ts";
import {
  MAX_THREADS_PER_DAY,
  NEW_THREAD_INTERVAL,
  POST_GAP_MAX,
  POST_GAP_MIN,
  lastPostedAt,
  revealTimes,
  seedThreads,
  shouldCreateThread,
  shownCount,
  type SharedThread,
} from "../lib/boardRules.ts";

const T0 = 1_800_000_000_000;
const thread: SharedThread = { ...MOCK_BOARD.threads[0], createdAt: T0 };

test("1件目のレスは、スレッドが立った時刻に見える", () => {
  assert.equal(revealTimes(thread)[0], T0);
  assert.equal(shownCount(thread, T0 - 1), 0);
  assert.equal(shownCount(thread, T0), 1);
});

test("レスとレスのあいだは、決めた範囲の時間があく", () => {
  const times = revealTimes(thread);
  assert.equal(times.length, thread.posts.length);
  for (let k = 1; k < times.length; k++) {
    const gap = times[k] - times[k - 1];
    assert.ok(gap >= POST_GAP_MIN && gap < POST_GAP_MAX, `${k}件目のあいだ: ${gap}`);
  }
});

test("同じスレッドなら、何回計算してもレスの見える時刻は同じ（全員に同じものが見える）", () => {
  assert.deepEqual(revealTimes(thread), revealTimes({ ...thread, posts: [...thread.posts] }));
});

test("時間がたつと見えるレスが増え、最後は全部見える", () => {
  const times = revealTimes(thread);
  assert.equal(shownCount(thread, times[2]), 3);
  assert.equal(shownCount(thread, times.at(-1)! + 1), thread.posts.length);
});

test("最後にレスが付いた時刻（まだ立っていなければ 0）", () => {
  const times = revealTimes(thread);
  assert.equal(lastPostedAt(thread, T0 - 1), 0);
  assert.equal(lastPostedAt(thread, times[1] + 10), times[1]);
});

test("前のスレッドから時間がたっていたら、新しいスレッドを立てる", () => {
  assert.equal(shouldCreateThread(null, 0, T0), true);
  assert.equal(shouldCreateThread(T0, 0, T0 + NEW_THREAD_INTERVAL - 1), false);
  assert.equal(shouldCreateThread(T0, 0, T0 + NEW_THREAD_INTERVAL), true);
});

test("1日の上限まで立てたら、もう立てない", () => {
  assert.equal(shouldCreateThread(null, MAX_THREADS_PER_DAY, T0), false);
  assert.equal(shouldCreateThread(T0, MAX_THREADS_PER_DAY - 1, T0 + NEW_THREAD_INTERVAL), true);
});

test("最初のスレッドは、ID がかぶらないようにして、少しずつずらして立てる", () => {
  const seeds = seedThreads(MOCK_BOARD.threads, T0);
  assert.equal(seeds.length, MOCK_BOARD.threads.length);
  assert.equal(new Set(seeds.map((t) => t.id)).size, seeds.length);
  assert.equal(seeds[0].createdAt, T0);
  for (let i = 1; i < seeds.length; i++) assert.ok(seeds[i].createdAt > seeds[i - 1].createdAt);
});
