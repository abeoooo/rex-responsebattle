// このファイルは何をするか：
// lib/battleThread.ts（終わったレスバを、掲示板のスレッドの形に変える）のテスト。
// 名前・アイコンの出し方、「>>番号」の付け方、勝ち負けを書かないことを確かめる。

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Battle } from "@/types";
import { battleToThread } from "../lib/battleThread.ts";
import { makeAvatar, makeTurn } from "./helpers.ts";

const ICON = "https://cdn.discordapp.com/avatars/1/abc.png";

function makeBattle(): Battle {
  const a = { ...makeAvatar(), name: "たろう", iconUrl: ICON, persona: "秘密のメモ" };
  const b = { ...makeAvatar(), name: "はなこ", iconUrl: "https://example.com/tracker.png" };
  const turns = [makeTurn(0, 30), makeTurn(1, 10), makeTurn(0, 5)].map((t, i) => ({ ...t, text: `発言${i + 1}` }));
  return { avatars: [a, b], turns, winner: 0 };
}

test("タイトルは【レスバ】と最初のつぶやき。スレ主はプレイヤー1", () => {
  const thread = battleToThread(makeBattle(), "  きのこ派 vs たけのこ派  ");
  assert.equal(thread.title, "【レスバ】きのこ派 vs たけのこ派");
  assert.equal(thread.createdBy, 0);
});

test("住人は、レスバに出た人たち（名前・タイプ）", () => {
  const { residents } = battleToThread(makeBattle(), "お題");
  assert.deepEqual(
    residents.map((r) => [r.name, r.type]),
    [["たろう", "INTJ"], ["はなこ", "INTJ"]],
  );
  assert.equal(new Set(residents.map((r) => r.id)).size, 2);
});

test("アイコンは Discord の画像だけ出す。人物メモは出さない", () => {
  const thread = battleToThread(makeBattle(), "お題");
  assert.equal(thread.residents[0].iconUrl, ICON);
  assert.equal(thread.residents[1].iconUrl, undefined);
  assert.ok(!JSON.stringify(thread).includes("秘密のメモ"));
});

test("言い返した相手の、直前のレスに「>>番号」を付ける", () => {
  const { posts } = battleToThread(makeBattle(), "お題");
  assert.equal(posts[0].text, "発言1");
  assert.equal(posts[1].text, ">>1\n発言2");
  assert.equal(posts[2].text, ">>2\n発言3");
  assert.deepEqual(posts.slice(0, 3).map((p) => p.author), [0, 1, 0]);
});

test("勝ち負けや順位は書かない（レスはレスバの発言だけ）", () => {
  const battle = makeBattle();
  const { posts } = battleToThread(battle, "お題");
  assert.equal(posts.length, battle.turns.length);
  assert.ok(!posts.some((p) => /勝者|引き分け|残りHP/.test(p.text)));
});

test("名前が空や長すぎるときも、掲示板に出せる形にする", () => {
  const battle = makeBattle();
  battle.avatars[0] = { ...battle.avatars[0], name: "   " };
  battle.avatars[1] = { ...battle.avatars[1], name: "あ".repeat(50) };
  const { residents } = battleToThread(battle, "お題");
  assert.equal(residents[0].name, "名無し");
  assert.equal(residents[1].name.length, 20);
});
