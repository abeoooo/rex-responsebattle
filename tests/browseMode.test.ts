// このファイルは何をするか：
// Disstter の「見るだけモード」の決まりごと（lib/browseMode.ts）と、
// 見るだけモードでタイムラインに流すレスバの数（lib/pastBattles.ts の pastBattleLimit）を確かめるテスト。

import assert from "node:assert/strict";
import { test } from "node:test";
import { BROWSE_URL, GUEST_AVATAR, isBrowseSearch } from "../lib/browseMode.ts";
import { BROWSE_LIMIT, TIMELINE_LIMIT, pastBattleLimit } from "../lib/pastBattles.ts";

test("見るだけモード：URL に ?browse=1 が付いているときだけ", () => {
  assert.equal(isBrowseSearch("?browse=1"), true);
  assert.equal(isBrowseSearch("?demo=1&browse=1"), true);
  assert.equal(isBrowseSearch(""), false);
  assert.equal(isBrowseSearch("?review=1"), false); // 勝敗画面の「レスバを見返す」は、見るだけモードではない
  assert.equal(isBrowseSearch("?browse=0"), false);
});

test("見るだけモード：入口の URL を開くと、見るだけモードになる", () => {
  const url = new URL(BROWSE_URL, "http://localhost");
  assert.equal(url.pathname, "/battle");
  assert.equal(isBrowseSearch(url.search), true);
});

test("見るだけモード：診断していない人は「ゲスト」として見る", () => {
  assert.equal(GUEST_AVATAR.name, "ゲスト");
  for (const value of Object.values(GUEST_AVATAR.stats)) assert.ok(value >= 1 && value <= 10);
});

test("今までのレスバの数：ふだんは少なめ、見るだけモード（?all=1）は多め", () => {
  assert.equal(pastBattleLimit(new URLSearchParams("")), TIMELINE_LIMIT);
  assert.equal(pastBattleLimit(new URLSearchParams("all=1")), BROWSE_LIMIT);
  assert.equal(pastBattleLimit(new URLSearchParams("all=0")), TIMELINE_LIMIT);
  assert.ok(BROWSE_LIMIT > TIMELINE_LIMIT);
});
