// このファイルは何をするか：
// バトルの「ルール」を計算する関数を置く（ダメージ計算・勝敗判定・HPの推移）。
// LLMには点数だけ付けさせ、ダメージはここで計算する。バランス調整はこのファイルの定数をいじる。

import type { Avatar, PlayerIndex, Scores, Turn } from "@/types";

/** 最大HP */
export const MAX_HP = 100;

/**
 * 攻撃側の倍率：論理力・煽り力・ユーモアの合計で決まる（0.6〜1.5）
 * ステータス合計 3 → 0.6、30 → 1.5
 */
export function attackMultiplier(attacker: Avatar): number {
  const { logic, provoke, humor } = attacker.stats;
  return 0.5 + (logic + provoke + humor) / 30;
}

/**
 * 防御側のメンタル係数：メンタルが高いほど大きく、ダメージが減る（0.6〜1.5）
 */
export function mentalFactor(defender: Avatar): number {
  return 0.5 + defender.stats.mental / 10;
}

/**
 * ダメージ = 審判の点数（合計 0〜30） × 攻撃側の倍率 ÷ 防御側のメンタル係数
 */
export function calcDamage(scores: Scores, attacker: Avatar, defender: Avatar): number {
  const total = scores.logic + scores.counter + scores.fun;
  return Math.max(0, Math.round((total * attackMultiplier(attacker)) / mentalFactor(defender)));
}

/** 相手のプレイヤー番号 */
export const opponentOf = (p: PlayerIndex): PlayerIndex => (p === 0 ? 1 : 0);

/**
 * 各発言のあとの HP を配列で返す（バトル画面のアニメーション用）。
 * 戻り値の hpAfter[i] は「i 番目の発言が終わった時点の [P1のHP, P2のHP]」
 */
export function hpTimeline(turns: Turn[]): [number, number][] {
  const hp: [number, number] = [MAX_HP, MAX_HP];
  return turns.map((t) => {
    const target = opponentOf(t.speaker);
    hp[target] = Math.max(0, hp[target] - t.damage);
    return [hp[0], hp[1]];
  });
}

/** 最終HPから勝者を決める */
export function decideWinner(turns: Turn[]): PlayerIndex | "draw" {
  const last = hpTimeline(turns).at(-1) ?? [MAX_HP, MAX_HP];
  if (last[0] === last[1]) return "draw";
  return last[0] > last[1] ? 0 : 1;
}
