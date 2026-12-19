// このファイルは何をするか：
// lib/battle.ts（ダメージ計算・HPの推移・勝敗判定）が正しく動くかを確かめるテスト。
// バランス調整で数字を変えたら `npm test` を実行して、壊れていないか確認する。
//
// テストの読み方：
//   test("こうなるはず", () => { assert.equal(実際の値, 期待する値); });
//   実際の値と期待する値が違うと ❌ になり、どこが違うか表示される。

import assert from "node:assert/strict";
import { test } from "node:test";
import { MAX_HP, attackMultiplier, calcDamage, decideWinner, finishBattle, hpTimeline, isKnockedOut, mentalFactor, opponentOf } from "../lib/battle.ts";
import { makeAvatar, makeTurn } from "./helpers.ts";

// 小数の計算はわずかにずれることがあるので、「ほぼ同じ」なら OK とする
const assertClose = (actual: number, expected: number) =>
  assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} が ${expected} になっていません`);

// ===== 攻撃側の倍率 =====

test("攻撃倍率：ステータスが全部1なら 0.6、全部10なら 1.5", () => {
  assertClose(attackMultiplier(makeAvatar({ logic: 1, provoke: 1, humor: 1 })), 0.6);
  assertClose(attackMultiplier(makeAvatar({ logic: 10, provoke: 10, humor: 10 })), 1.5);
});

test("攻撃倍率：メンタルは攻撃力に影響しない", () => {
  assertClose(attackMultiplier(makeAvatar({ mental: 1 })), attackMultiplier(makeAvatar({ mental: 10 })));
});

// ===== 防御側のメンタル係数 =====

test("メンタル係数：メンタル1なら 0.6、10なら 1.5", () => {
  assertClose(mentalFactor(makeAvatar({ mental: 1 })), 0.6);
  assertClose(mentalFactor(makeAvatar({ mental: 10 })), 1.5);
});

// ===== ダメージ計算 =====

test("ダメージ：ステータスが全部5同士なら、審判の点数の合計がそのままダメージになる", () => {
  // 攻撃倍率 = 0.5 + 15/30 = 1.0、メンタル係数 = 0.5 + 5/10 = 1.0
  const damage = calcDamage({ logic: 5, counter: 6, fun: 7 }, makeAvatar(), makeAvatar());
  assert.equal(damage, 18);
});

test("ダメージ：点数が全部0ならダメージも0", () => {
  assert.equal(calcDamage({ logic: 0, counter: 0, fun: 0 }, makeAvatar(), makeAvatar()), 0);
});

test("ダメージ：攻撃側のステータスが高いほど大きい", () => {
  const scores = { logic: 5, counter: 5, fun: 5 };
  const weak = calcDamage(scores, makeAvatar({ logic: 1, provoke: 1, humor: 1 }), makeAvatar());
  const strong = calcDamage(scores, makeAvatar({ logic: 10, provoke: 10, humor: 10 }), makeAvatar());
  assert.ok(strong > weak, `強い分身(${strong})が弱い分身(${weak})より大きくなっていません`);
});

test("ダメージ：防御側のメンタルが高いほど小さい", () => {
  const scores = { logic: 5, counter: 5, fun: 5 };
  const vsWeakMental = calcDamage(scores, makeAvatar(), makeAvatar({ mental: 1 }));
  const vsStrongMental = calcDamage(scores, makeAvatar(), makeAvatar({ mental: 10 }));
  assert.ok(vsStrongMental < vsWeakMental, `メンタル10(${vsStrongMental})がメンタル1(${vsWeakMental})より小さくなっていません`);
});

test("ダメージ：必ず0以上の整数になる", () => {
  const damage = calcDamage({ logic: 3, counter: 3, fun: 1 }, makeAvatar({ logic: 2 }), makeAvatar({ mental: 8 }));
  assert.ok(Number.isInteger(damage) && damage >= 0, `ダメージが ${damage} になっています`);
});

test("ダメージ：最強の攻撃 vs 最弱のメンタルでも、1発で倒せない（バランスの確認）", () => {
  const max = calcDamage(
    { logic: 10, counter: 10, fun: 10 },
    makeAvatar({ logic: 10, provoke: 10, humor: 10 }),
    makeAvatar({ mental: 1 }),
  );
  assert.ok(max < MAX_HP, `最大ダメージが ${max} で、HP(${MAX_HP})を1発で削り切ってしまいます`);
});

// ===== HPの推移 =====

test("相手の番号：0の相手は1、1の相手は0", () => {
  assert.equal(opponentOf(0), 1);
  assert.equal(opponentOf(1), 0);
});

test("HPの推移：発言した人の「相手」のHPが減る", () => {
  const timeline = hpTimeline([makeTurn(0, 10), makeTurn(1, 25), makeTurn(0, 5)]);
  assert.deepEqual(timeline, [
    [100, 90], // P1が10ダメージ与えた → P2が90
    [75, 90], // P2が25ダメージ与えた → P1が75
    [75, 85], // P1が5ダメージ与えた → P2が85
  ]);
});

test("HPの推移：HPは0より下にならない", () => {
  const timeline = hpTimeline([makeTurn(0, 80), makeTurn(0, 80)]);
  assert.deepEqual(timeline.at(-1), [100, 0]);
});

// ===== 勝敗判定 =====

test("勝敗：最後にHPが多く残っている方が勝ち", () => {
  assert.equal(decideWinner([makeTurn(0, 30), makeTurn(1, 10)]), 0); // P1=90, P2=70
  assert.equal(decideWinner([makeTurn(0, 10), makeTurn(1, 30)]), 1); // P1=70, P2=90
});

test("勝敗：HPが同じなら引き分け", () => {
  assert.equal(decideWinner([makeTurn(0, 20), makeTurn(1, 20)]), "draw");
});

test("勝敗：発言が1つもなければ引き分け", () => {
  assert.equal(decideWinner([]), "draw");
});

// ===== 決着（HPが0になるまで続く） =====

test("決着：HPが0になった発言で打ち切り、その後の発言は捨てる", () => {
  const turns = finishBattle([makeTurn(0, 60), makeTurn(1, 10), makeTurn(0, 50), makeTurn(1, 10)]);
  assert.equal(turns.length, 3); // 3番目の発言でプレイヤー2のHPが0になる
  assert.equal(isKnockedOut(turns), true);
  assert.equal(decideWinner(turns), 0);
});

test("決着：誰もHPが0にならなければ、最後の発言で相手を倒す（終わらないバトルを防ぐ）", () => {
  const turns = finishBattle([makeTurn(0, 10), makeTurn(1, 20)]);
  assert.equal(turns.length, 2);
  assert.equal(turns[1].damage, MAX_HP); // プレイヤー1のHPは100残っていたので、100ダメージになる
  assert.deepEqual(hpTimeline(turns).at(-1), [0, 90]);
  assert.equal(decideWinner(turns), 1);
});
