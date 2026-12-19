// このファイルは何をするか：
// lib/boardRules.ts（AI の掲示板を全員で共有するための、時間の計算）のテスト。
// レスが見える時刻が「いつ・どこで計算しても同じ」になるか、次のスレッドを立てる判断が正しいかを確かめる。

import assert from "node:assert/strict";
import { test } from "node:test";
import { MOCK_BOARD } from "../data/thread.ts";
import {
  BOARDS,
  boardOf,
  CONTINUE_LEAD,
  CONTINUE_WINDOW,
  MAX_THREADS_PER_DAY,
  POPULARITY,
  POSTS_PER_BATCH,
  needsMorePosts,
  nextBatchSize,
  popularityOf,
  scheduleTimes,
  targetPostCount,
  type Popularity,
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

// ===== 人気度（過疎・ふつう・人気・祭り）と、続きのレス =====

test("人気度は、だいたい決めた割合でばらける（過疎も祭りもある）", () => {
  const counts: Record<Popularity, number> = { dead: 0, normal: 0, hot: 0, festival: 0 };
  for (let i = 0; i < 4000; i++) counts[popularityOf(`thread-${i}`)]++;
  for (const key of Object.keys(POPULARITY) as Popularity[]) {
    const ratio = counts[key] / 4000;
    const expected = POPULARITY[key].weight / 100;
    assert.ok(Math.abs(ratio - expected) < 0.04, `${key}: ${ratio}（期待 ${expected}）`);
  }
});

test("最終的なレスの数は、人気度の範囲に入り、同じスレッドならいつも同じ", () => {
  for (let i = 0; i < 300; i++) {
    const id = `thread-${i}`;
    const p = POPULARITY[popularityOf(id)];
    const n = targetPostCount(id);
    assert.ok(n >= p.minPosts && n <= p.maxPosts, `${id}: ${n}`);
    assert.equal(targetPostCount(id), n);
  }
});

test("見える時刻：スレ立ては start ちょうど、続きは start から少しあけ、人気度の間隔で並ぶ", () => {
  const fixed = () => 0.5;
  const { gapMin, gapMax } = POPULARITY.hot;
  const gap = gapMin + Math.floor(0.5 * (gapMax - gapMin));
  assert.deepEqual(scheduleTimes("hot", T0, 3, true, fixed), [T0, T0 + gap, T0 + 2 * gap]);
  assert.deepEqual(scheduleTimes("hot", T0, 2, false, fixed), [T0 + gap, T0 + 2 * gap]);
});

test("レスに保存した時刻（at）があれば、その時刻に見える", () => {
  const t: SharedThread = {
    id: "x",
    title: "t",
    createdBy: 0,
    createdAt: T0,
    posts: [
      { author: 0, text: "1", at: T0 },
      { author: 1, text: "2", at: T0 + 90_000 },
    ],
  };
  assert.deepEqual(revealTimes(t), [T0, T0 + 90_000]);
  assert.equal(shownCount(t, T0 + 60_000), 1);
});

/** 人気度が決まった id を探す（テスト用） */
function idOf(popularity: Popularity): string {
  for (let i = 0; ; i++) if (popularityOf(`find-${i}`) === popularity) return `find-${i}`;
}

test("続きを作るのは、人気のスレッドで、作ってあるレスをもうすぐ出し切るときだけ", () => {
  const id = idOf("festival");
  const posts = Array.from({ length: 20 }, (_, k) => ({ author: 0, text: `${k}`, at: T0 + k * 1000 }));
  const t: SharedThread = { id, title: "祭り", createdBy: 0, createdAt: T0, posts };
  const last = T0 + 19_000;
  assert.equal(needsMorePosts(t, last - CONTINUE_LEAD - 1), false); // まだ残りが多い
  assert.equal(needsMorePosts(t, last - CONTINUE_LEAD + 1), true); // もうすぐ出し切る
  assert.equal(needsMorePosts(t, last + CONTINUE_WINDOW + 1), false); // 止まってから時間がたちすぎた
  assert.equal(nextBatchSize(t), Math.min(POSTS_PER_BATCH, targetPostCount(id) - 20));

  const dead: SharedThread = { ...t, id: idOf("dead"), posts: posts.slice(0, 3) };
  assert.equal(needsMorePosts(dead, last), false); // 過疎スレは伸ばさない
});

test("板は、だいたい決めた割合でばらけ、同じスレッドならいつも同じ板", () => {
  const counts: Record<string, number> = {};
  for (let i = 0; i < 4000; i++) {
    const b = boardOf(`thread-${i}`);
    counts[b] = (counts[b] ?? 0) + 1;
  }
  for (const key of Object.keys(BOARDS) as (keyof typeof BOARDS)[]) {
    const ratio = (counts[key] ?? 0) / 4000;
    assert.ok(Math.abs(ratio - BOARDS[key].weight / 100) < 0.04, `${key}: ${ratio}`);
  }
  assert.equal(boardOf("abc"), boardOf("abc"));
});
