// このファイルは何をするか：
// components/likes.ts（レスバの発言の、いいね・リポスト・表示回数と、その伸び方）が、本物の X らしい数になるかを確かめるテスト。

import assert from "node:assert/strict";
import { test } from "node:test";
import { BUZZ_GROW_MS, HIT_TURNS, NORMAL_GROW_MS, growthAt, grown, hitTurns, turnCounts } from "../components/likes.ts";
import type { Turn } from "../types/index.ts";
import { makeTurn } from "./helpers.ts";

/** 審判の点数の合計が total の発言 */
const withScore = (total: number, text = "テスト発言"): Turn => ({
  ...makeTurn(0, 5),
  text,
  scores: { logic: Math.min(10, total), counter: Math.min(10, Math.max(0, total - 10)), fun: Math.max(0, total - 20) },
});

test("バズる発言：審判の点数が高い順に HIT_TURNS 個。同じ点なら先の発言", () => {
  const turns = [withScore(10), withScore(25), withScore(18), withScore(25), withScore(5)];
  assert.equal(HIT_TURNS, 2);
  assert.deepEqual([...hitTurns(turns)].sort(), [1, 3]);
  assert.deepEqual([...hitTurns([withScore(20), withScore(20), withScore(20)])].sort(), [0, 1]);
});

test("ふつうの発言：いいねは数件〜50件未満、表示回数はいいねの数十倍", () => {
  for (const total of [0, 10, 20, 30]) {
    for (let i = 0; i < 20; i++) {
      const c = turnCounts(withScore(total, `発言${i}`), i, false);
      assert.ok(c.likes >= 3 && c.likes < 50, `いいね ${c.likes}`);
      const rate = c.likes / c.views;
      assert.ok(rate > 0.005 && rate < 0.03, `いいね率 ${rate}`); // 0.5〜3%
      assert.ok(c.reposts <= c.likes / 5, `リポスト ${c.reposts}`);
    }
  }
});

test("バズった発言：いいねは数百〜2,000件ほどで、ふつうの発言よりずっと多い", () => {
  for (let i = 0; i < 20; i++) {
    const hit = turnCounts(withScore(20, `発言${i}`), i, true);
    const normal = turnCounts(withScore(20, `発言${i}`), i, false);
    assert.ok(hit.likes >= 400 && hit.likes < 2000, `いいね ${hit.likes}`);
    assert.ok(hit.likes > normal.likes * 10);
    const rate = hit.likes / hit.views;
    assert.ok(rate > 0.01 && rate < 0.03, `いいね率 ${rate}`);
  }
});

test("同じ発言なら、いつも同じ数（PC とスマホでそろう）", () => {
  assert.deepEqual(turnCounts(withScore(15, "同じ"), 3, false), turnCounts(withScore(15, "同じ"), 3, false));
});

test("伸び方：投稿直後は0。ふつうは最初が速く、バズは途中から一気に増える。最後は伸びきる", () => {
  assert.equal(growthAt(0, false), 0);
  assert.equal(growthAt(0, true), 0);
  // 投稿から4秒：ふつうは2割ほど、バズはまだほとんど増えていない
  assert.ok(growthAt(4000, false) > 0.15 && growthAt(4000, false) < 0.35);
  assert.ok(growthAt(4000, true) < 0.02);
  // バズは後半で一気に増える（前半より後半の増え方が大きい）
  assert.ok(growthAt(BUZZ_GROW_MS, true) - growthAt(BUZZ_GROW_MS / 2, true) > growthAt(BUZZ_GROW_MS / 2, true));
  assert.equal(growthAt(NORMAL_GROW_MS, false), 1);
  assert.equal(growthAt(BUZZ_GROW_MS * 2, true), 1);
});

test("伸び具合の分だけの数字になる", () => {
  assert.deepEqual(grown({ likes: 100, reposts: 20, views: 5000 }, 0.5), { likes: 50, reposts: 10, views: 2500 });
});
