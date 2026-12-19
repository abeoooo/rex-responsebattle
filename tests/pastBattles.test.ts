// このファイルは何をするか：
// lib/pastBattles.ts（ほかの人たちの今までのレスバを、タイムラインに流すための決まりごと）のテスト。
// 保存する中身（名前・アイコン・発言だけ。人物メモは残さない）、時刻の文字、自分のレスバの見分け方を確かめる。

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Battle } from "@/types";
import { agoLabel, isSameBattle, toPastBattle, type PastBattle } from "../lib/pastBattles.ts";
import { makeAvatar, makeTurn } from "./helpers.ts";

const ICON = "https://cdn.discordapp.com/avatars/1/abc.png";

function makeBattle(): Battle {
  const a = { ...makeAvatar(), name: "たろう", iconUrl: ICON, persona: "秘密のメモ" };
  const b = { ...makeAvatar(), name: "はなこ", iconUrl: "https://example.com/tracker.png" };
  return { avatars: [a, b], turns: [makeTurn(0, 30), makeTurn(1, 10)], winner: 0 };
}

test("名前・タイプ・Discord のアイコン・最初のつぶやき・発言を残す", () => {
  const past = toPastBattle(makeBattle(), "  きのこ派 vs たけのこ派 ");
  assert.equal(past.opening, "きのこ派 vs たけのこ派");
  assert.deepEqual(past.players, [
    { name: "たろう", type: "INTJ", iconUrl: ICON },
    { name: "はなこ", type: "INTJ" }, // Discord 以外の画像は残さない
  ]);
  assert.deepEqual(past.turns, [
    { speaker: 0, target: 1, text: "テスト発言" },
    { speaker: 1, target: 0, text: "テスト発言" },
  ]);
});

test("人物メモや採点は残さない", () => {
  const json = JSON.stringify(toPastBattle(makeBattle(), "お題"));
  assert.ok(!json.includes("秘密のメモ"));
  assert.ok(!json.includes("scores") && !json.includes("damage"));
});

test("名前が空や長すぎるときも、出せる形にする", () => {
  const battle = makeBattle();
  battle.avatars[0] = { ...battle.avatars[0], name: "  " };
  battle.avatars[1] = { ...battle.avatars[1], name: "あ".repeat(50) };
  const { players } = toPastBattle(battle, "お題");
  assert.equal(players[0].name, "名無し");
  assert.equal(players[1].name.length, 20);
});

test("時刻の文字：○分 → ○時間 → ○月○日", () => {
  const now = new Date(2026, 11, 19, 20, 0).getTime();
  assert.equal(agoLabel(now - 10_000, now), "1分");
  assert.equal(agoLabel(now - 25 * 60_000, now), "25分");
  assert.equal(agoLabel(now - 3 * 60 * 60_000, now), "3時間");
  assert.equal(agoLabel(new Date(2026, 11, 17, 12, 0).getTime(), now), "12月17日");
});

test("いま見ている自分のレスバと同じものを見分ける", () => {
  const past: PastBattle = { id: "x", createdAt: 0, ...toPastBattle(makeBattle(), "お題") };
  assert.equal(isSameBattle(past, "お題", "たろう"), true);
  assert.equal(isSameBattle(past, "ちがうお題", "たろう"), false);
  assert.equal(isSameBattle(past, "お題", "はなこ"), false);
  assert.equal(isSameBattle(past, null, "たろう"), false);
});
