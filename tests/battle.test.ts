// このファイルは何をするか：
// lib/battle.ts（ダメージ計算・HPの推移・勝敗判定）が正しく動くかを確かめるテスト。
// バランス調整で数字を変えたら `npm test` を実行して、壊れていないか確認する。
//
// テストの読み方：
//   test("こうなるはず", () => { assert.equal(実際の値, 期待する値); });
//   実際の値と期待する値が違うと ❌ になり、どこが違うか表示される。

import assert from "node:assert/strict";
import { test } from "node:test";
import { DAMAGE_SCALE, MAX_HP, attackMultiplier, calcDamage, decideWinner, finalHp, hpTimeline, mentalFactor, opponentOf, pickTarget, ranking, speakerAt } from "../lib/battle.ts";
import { ROUNDS } from "../lib/prompt.ts";
import { makeAvatar, makeTurn } from "./helpers.ts";

// 小数の計算はわずかにずれることがあるので、「ほぼ同じ」なら OK とする
const assertClose = (actual: number, expected: number) =>
  assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} が ${expected} になっていません`);

// ===== 攻撃側の倍率 =====

test("攻撃倍率：ステータスが全部1なら 0.9、全部10なら 1.1", () => {
  assertClose(attackMultiplier(makeAvatar({ logic: 1, provoke: 1, humor: 1 })), 0.9);
  assertClose(attackMultiplier(makeAvatar({ logic: 10, provoke: 10, humor: 10 })), 1.1);
});

test("攻撃倍率：メンタルは攻撃力に影響しない", () => {
  assertClose(attackMultiplier(makeAvatar({ mental: 1 })), attackMultiplier(makeAvatar({ mental: 10 })));
});

// ===== 防御側のメンタル係数 =====

test("メンタル係数：メンタル1なら 0.9、10なら 1.1", () => {
  assertClose(mentalFactor(makeAvatar({ mental: 1 })), 0.9);
  assertClose(mentalFactor(makeAvatar({ mental: 10 })), 1.1);
});

// ===== ダメージ計算 =====

test("ダメージ：ステータスが全部5同士なら、審判の点数の合計 × DAMAGE_SCALE がダメージになる", () => {
  // 攻撃倍率 = 0.5 + 15/30 = 1.0、メンタル係数 = 0.5 + 5/10 = 1.0 → 18 × 0.3 = 5.4 → 5
  const damage = calcDamage({ logic: 5, counter: 6, fun: 7 }, makeAvatar(), makeAvatar());
  assert.equal(damage, Math.round(18 * DAMAGE_SCALE));
});

test("ダメージ：ふつうの強さ同士なら、20発言（1人10回言い返される）が終わっても、HPが残る（バランスの確認）", () => {
  // AI の審判は、だいたい 5〜7 点を付ける。少し高めの 7 点ずつで確かめる
  const turns = Array.from({ length: ROUNDS * 2 }, (_, i) => ({
    ...makeTurn((i % 2) as 0 | 1, 0),
    damage: calcDamage({ logic: 7, counter: 7, fun: 7 }, makeAvatar(), makeAvatar()),
  }));
  for (const hp of finalHp(turns)) assert.ok(hp > 0, `HP が ${hp} まで減って、引き分けになりやすくなっています`);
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

// ===== 乱戦（3〜4人） =====

test("乱戦：ダメージは、言い返した相手（target）だけが受ける", () => {
  const timeline = hpTimeline([makeTurn(0, 10, 2), makeTurn(1, 20, 2), makeTurn(2, 5, 0)], 3);
  assert.deepEqual(timeline, [
    [100, 100, 90],
    [100, 100, 70],
    [95, 100, 70],
  ]);
});

test("乱戦：残りHPがいちばん多い人が勝ち。いちばん多い人が2人以上なら引き分け", () => {
  assert.equal(decideWinner([makeTurn(0, 30, 1), makeTurn(1, 20, 2), makeTurn(2, 10, 0)], 3), 0); // 90, 70, 80
  assert.equal(decideWinner([makeTurn(0, 30, 1), makeTurn(1, 30, 2)], 4), "draw"); // 100, 70, 70, 100
});

test("乱戦：順位は残りHPが多い順。同じHPなら、先に参加した人が上", () => {
  assert.deepEqual(ranking([makeTurn(0, 30, 1), makeTurn(1, 10, 3), makeTurn(3, 10, 0)], 4), [2, 0, 3, 1]); // 90, 70, 100, 90
});

test("乱戦：何も起きていなければ、全員 MAX_HP", () => {
  assert.deepEqual(finalHp([], 4), [MAX_HP, MAX_HP, MAX_HP, MAX_HP]);
});

test("話す順番：人数ぶん順番に回る（全員が同じくらい話す）", () => {
  assert.deepEqual(Array.from({ length: 8 }, (_, i) => speakerAt(i, 3)), [0, 1, 2, 0, 1, 2, 0, 1]);
  assert.deepEqual(Array.from({ length: 4 }, (_, i) => speakerAt(i, 2)), [0, 1, 0, 1]);
});

test("言い返す相手：AI が書いた相手が正しければ、そのまま使う", () => {
  assert.equal(pickTarget(2, 0, 3, 4), 2);
});

test("言い返す相手：自分自身・範囲外・数字でないときは、直前に話した人にする", () => {
  assert.equal(pickTarget(1, 1, 0, 3), 0); // 自分
  assert.equal(pickTarget(5, 1, 0, 3), 0); // 範囲外
  assert.equal(pickTarget("2", 1, 0, 3), 0); // 文字
  assert.equal(pickTarget(undefined, 0, null, 3), 1); // 最初の発言（直前の人がいない）は、次に話す人
});

test("言い返す相手：1対1のときは、AI が何を書いても相手", () => {
  assert.equal(pickTarget(0, 0, null, 2), 1);
  assert.equal(pickTarget(undefined, 1, 0, 2), 0);
});

test("ダメージ：ステータスが全部1の分身でも、審判の点数で上回れば、全部9の分身に勝てる（バランスの確認）", () => {
  const weak = makeAvatar({ logic: 1, provoke: 1, mental: 1, humor: 1 });
  const strong = makeAvatar({ logic: 9, provoke: 9, mental: 9, humor: 9 });
  // 弱い分身（0）がうまく言い返して 8 点ずつ、強い分身（1）は 5 点ずつ
  const turns = Array.from({ length: 20 }, (_, i) => {
    const speaker = (i % 2) as 0 | 1;
    const score = speaker === 0 ? 8 : 5;
    const [attacker, defender] = speaker === 0 ? [weak, strong] : [strong, weak];
    return { ...makeTurn(speaker, 0), damage: calcDamage({ logic: score, counter: score, fun: score }, attacker, defender) };
  });
  assert.equal(decideWinner(turns), 0);
});
