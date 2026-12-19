// このファイルは何をするか：
// lib/vote.ts（レスバのあとの投票：締め切り・票から勝者を決める・送られてきた票のチェック）が正しく動くかを確かめるテスト。

import assert from "node:assert/strict";
import { test } from "node:test";
import { TURN_INTERVAL_MS } from "../lib/sharedBattle.ts";
import {
  VOTE_DURATION_MS,
  countVotes,
  decideVoteWinner,
  isVoteClosed,
  parseChoice,
  parseVoterId,
  voteDeadline,
  voteRanking,
} from "../lib/vote.ts";
import { makeTurn } from "./helpers.ts";

// 1対1で、P1 が P2 に 30 ダメージ（残りHP：P1 = 100、P2 = 70）
const P1_AHEAD = [makeTurn(0, 30), makeTurn(1, 0)];
// 1対1で、どちらもダメージなし（残りHPが同じ）
const EVEN = [makeTurn(0, 0), makeTurn(1, 0)];

// ===== 締め切り =====

test("締め切り：最後の発言が出てから VOTE_DURATION_MS 後", () => {
  // 発言が 20 個なら、最後の発言はスレッドを開いてから 19 × TURN_INTERVAL_MS 後に出る
  assert.equal(voteDeadline(1000, 20), 1000 + 19 * TURN_INTERVAL_MS + VOTE_DURATION_MS);
});

test("締め切り：PC がスレッドをまだ開いていなければ、決まらない", () => {
  assert.equal(voteDeadline(null, 20), null);
});

test("締め切り：PC が締め切ったか、締め切り時刻を過ぎたら締め切り", () => {
  assert.equal(isVoteClosed(null, 5000, 4999), false);
  assert.equal(isVoteClosed(null, 5000, 5000), true);
  assert.equal(isVoteClosed(1234, 5000, 0), true); // 時刻の前でも、PC が締め切ったら締め切り
  assert.equal(isVoteClosed(null, null, 9_999_999), false); // 締め切り時刻が決まっていなければ、PC が締め切るまで受け付ける
});

// ===== 票を数える =====

test("票を数える：プレイヤーごとの数になり、範囲外の番号は数えない", () => {
  assert.deepEqual(countVotes([0, 1, 1, 2, 5, -1, 1.5], 3), [1, 2, 1]);
});

// ===== 勝者を決める =====

test("勝者：いちばん票が多い人が勝つ（残りHPが少なくても）", () => {
  assert.deepEqual(decideVoteWinner([1, 3], P1_AHEAD), { winner: 1, reason: "votes" });
});

test("勝者：同票なら、残りHPが多い人が勝つ", () => {
  assert.deepEqual(decideVoteWinner([2, 2], P1_AHEAD), { winner: 0, reason: "votes_hp" });
});

test("勝者：同票で、残りHPも同じなら引き分け", () => {
  assert.deepEqual(decideVoteWinner([2, 2], EVEN), { winner: "draw", reason: "votes_hp" });
});

test("勝者：乱戦の同票は、票がいちばん多い人たちの中だけで残りHPを比べる", () => {
  // P3（番号2）は残りHPがいちばん多いが、票が少ないので勝てない
  const turns = [makeTurn(0, 30, 1), makeTurn(1, 10, 0), makeTurn(2, 0, 0)]; // 残りHP：90, 70, 100
  assert.deepEqual(decideVoteWinner([3, 3, 1], turns), { winner: 0, reason: "votes_hp" });
});

test("勝者：1票も入らなければ、今までどおり残りHPで決める", () => {
  assert.deepEqual(decideVoteWinner([0, 0], P1_AHEAD), { winner: 0, reason: "hp" });
  assert.deepEqual(decideVoteWinner([0, 0], EVEN), { winner: "draw", reason: "hp" });
});

test("順位：票が多い順。同じ票なら残りHPが多い順", () => {
  const turns = [makeTurn(0, 30, 1), makeTurn(1, 10, 0), makeTurn(2, 0, 0)]; // 残りHP：90, 70, 100
  assert.deepEqual(voteRanking([1, 4, 1], turns), [1, 2, 0]);
});

// ===== 送られてきた票のチェック =====

test("投票する人の番号：英数字とハイフンで 8〜64 文字だけ通す", () => {
  assert.equal(parseVoterId("3f2b8c1e-aaaa-bbbb-cccc-1234567890ab"), "3f2b8c1e-aaaa-bbbb-cccc-1234567890ab");
  assert.equal(parseVoterId("short"), null);
  assert.equal(parseVoterId("a".repeat(65)), null);
  assert.equal(parseVoterId("<script>alert(1)</script>"), null);
  assert.equal(parseVoterId(12345678), null);
});

test("選んだプレイヤー：0 〜 人数-1 の整数だけ通す", () => {
  assert.equal(parseChoice(0, 2), 0);
  assert.equal(parseChoice(3, 4), 3);
  assert.equal(parseChoice(2, 2), null);
  assert.equal(parseChoice(-1, 2), null);
  assert.equal(parseChoice(0.5, 2), null);
  assert.equal(parseChoice("1", 2), null);
});
