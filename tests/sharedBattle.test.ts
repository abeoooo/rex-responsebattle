// このファイルは何をするか：
// lib/sharedBattle.ts（PC が作ったレスバを、スマホに渡すときのチェック）が正しく動くかを確かめるテスト。
// 正しいレスバは通ること、人物メモが外れること、おかしな形・範囲外の番号・長すぎる文字は弾くことを見る。
// あわせて、PC とスマホで同じ時刻に発言を出すための計算（発言を出す時刻・時計のズレ）も見る。

import assert from "node:assert/strict";
import { test } from "node:test";
import { TURN_INTERVAL_MS, estimateServerOffset, parsePendingBattle, parseSharedBattle, parseThreadAt, turnDueAt } from "../lib/sharedBattle.ts";
import type { Battle } from "../types/index.ts";
import { makeAvatar, makeTurn } from "./helpers.ts";

const makeShared = (players = 2): { opening: string; battle: Battle } => {
  const avatars = Array.from({ length: players }, (_, i) => ({ ...makeAvatar(), name: `プレイヤー${i + 1}` }));
  const turns = Array.from({ length: 6 }, (_, i) => makeTurn((i % players) as 0 | 1 | 2 | 3, 10, ((i + 1) % players) as 0 | 1 | 2 | 3));
  return { opening: "きのこの山しか勝たん", battle: { avatars, turns, winner: 0 } };
};

test("正しいレスバは、そのまま通る（1対1・乱戦・引き分け）", () => {
  for (const players of [2, 3, 4]) {
    const input = makeShared(players);
    const parsed = parseSharedBattle(input);
    assert.ok(parsed);
    assert.equal(parsed.opening, input.opening);
    assert.equal(parsed.battle.avatars.length, players);
    assert.deepEqual(parsed.battle.turns, input.battle.turns);
  }
  const draw = makeShared();
  draw.battle.winner = "draw";
  assert.equal(parseSharedBattle(draw)?.battle.winner, "draw");
});

test("人物メモは外し、Discord のアイコンだけは残す", () => {
  const input = makeShared();
  input.battle.avatars[0] = { ...input.battle.avatars[0], persona: "人物メモ", iconUrl: "https://cdn.discordapp.com/avatars/1/a.png" };
  input.battle.avatars[1] = { ...input.battle.avatars[1], iconUrl: "https://example.com/a.png" };
  const parsed = parseSharedBattle(input);
  assert.ok(parsed);
  assert.equal(parsed.battle.avatars[0].persona, undefined);
  assert.equal(parsed.battle.avatars[0].iconUrl, "https://cdn.discordapp.com/avatars/1/a.png");
  assert.equal(parsed.battle.avatars[1].iconUrl, undefined); // Discord 以外の画像は出さない
  assert.ok(!JSON.stringify(parsed).includes("人物メモ"));
});

test("おかしな形のレスバは弾く", () => {
  const bad: unknown[] = [null, "文字", {}, { opening: "a" }, { battle: makeShared().battle }];
  const blank = makeShared();
  blank.opening = "   ";
  bad.push(blank);
  const longOpening = makeShared();
  longOpening.opening = "あ".repeat(201);
  bad.push(longOpening);
  const one = makeShared();
  one.battle.avatars = one.battle.avatars.slice(0, 1);
  bad.push(one);
  const noTurns = makeShared();
  noTurns.battle.turns = [];
  bad.push(noTurns);
  for (const input of bad) assert.equal(parseSharedBattle(input), null);
});

test("いない人の番号・範囲外の数字・長すぎる発言は弾く", () => {
  const outOfRange = makeShared(2);
  outOfRange.battle.turns[0] = { ...outOfRange.battle.turns[0], target: 2 };
  const badWinner = makeShared(2);
  badWinner.battle.winner = 3;
  const badScore = makeShared();
  badScore.battle.turns[0] = { ...badScore.battle.turns[0], scores: { logic: 11, counter: 0, fun: 0 } };
  const badDamage = makeShared();
  badDamage.battle.turns[0] = { ...badDamage.battle.turns[0], damage: -1 };
  const longText = makeShared();
  longText.battle.turns[0] = { ...longText.battle.turns[0], text: "あ".repeat(501) };
  for (const input of [outOfRange, badWinner, badScore, badDamage, longText]) assert.equal(parseSharedBattle(input), null);
});

test("発言を出す時刻：スレッドを開いた時刻から TURN_INTERVAL_MS ごと（開く前と1レス目は決めない）", () => {
  assert.equal(turnDueAt(0, 1000), null);
  assert.equal(turnDueAt(3, null), null);
  assert.equal(turnDueAt(1, 1000), 1000 + TURN_INTERVAL_MS);
  assert.equal(turnDueAt(5, 1000), 1000 + 5 * TURN_INTERVAL_MS);
});

test("時計のズレ：送った時刻と受け取った時刻の真ん中で、サーバーが答えたとみなす", () => {
  // この端末の 1000 に送り、1200 に受け取った。サーバーは 5100 と答えた → 真ん中の 1100 が 5100 にあたる
  assert.equal(estimateServerOffset(1000, 1200, 5100), 4000);
  assert.equal(estimateServerOffset(1000, 1000, 900), -100);
});

test("スレッドを開いた時刻：前後1分を超える・数でない値は、サーバーの今の時刻にする", () => {
  const now = 1_000_000;
  assert.equal(parseThreadAt(now - 300, now), now - 300);
  assert.equal(parseThreadAt(now + 59_000, now), now + 59_000);
  assert.equal(parseThreadAt(now - 61_000, now), now);
  for (const bad of [undefined, null, "123", Number.NaN, Number.POSITIVE_INFINITY]) assert.equal(parseThreadAt(bad, now), now);
});

test("レスバができる前に送るもの：出る人と最初のつぶやき（まだなら null）を通し、人物メモは外す", () => {
  const avatars = [
    { ...makeAvatar(), name: "プレイヤー1", persona: "ひみつのメモ" },
    { ...makeAvatar(), name: "プレイヤー2" },
  ];
  const before = parsePendingBattle({ avatars, opening: null });
  assert.equal(before?.opening, null);
  assert.equal(before?.avatars.length, 2);
  assert.equal("persona" in (before?.avatars[0] ?? {}), false, "人物メモはスマホに送らない");
  assert.equal(parsePendingBattle({ avatars })?.opening, null, "opening が無いときも、まだ打っていないとみなす");
  assert.equal(parsePendingBattle({ avatars, opening: "  きのこ派おる？ " })?.opening, "きのこ派おる？");
});

test("レスバができる前に送るもの：人数・つぶやきがおかしければ通さない", () => {
  const one = [{ ...makeAvatar(), name: "ひとり" }];
  assert.equal(parsePendingBattle({ avatars: one, opening: null }), null, "1人では始まらない");
  const two = [makeAvatar(), makeAvatar()];
  assert.equal(parsePendingBattle({ avatars: two, opening: "   " }), null);
  assert.equal(parsePendingBattle({ avatars: two, opening: "あ".repeat(201) }), null);
  assert.equal(parsePendingBattle({ avatars: two, opening: 3 }), null);
  assert.equal(parsePendingBattle(null), null);
});
