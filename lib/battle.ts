// このファイルは何をするか：
// バトルの「ルール」を計算する関数を置く（ダメージ計算・勝敗判定・HPの推移・話す順番）。
// LLMには点数だけ付けさせ、ダメージはここで計算する。バランス調整はこのファイルの定数をいじる。
//
// レスバは2〜4人。
//   2人のとき … 1対1。交互に話し、ダメージはいつも相手が受ける
//   3〜4人のとき … 乱戦。1人ずつ順番に話し（1 → 2 → 3 → 4 → 1 …）、発言ごとに「言い返した相手（target）」がダメージを受ける
// 最後に残りHPがいちばん多い人が勝ち。いちばん多い人が2人以上なら引き分け。

import type { Avatar, PlayerIndex, Scores, Turn } from "@/types";

/** 最大HP */
export const MAX_HP = 100;

/**
 * ダメージの大きさの調整。1人あたり10回ほど言い返されても、ふつうはHPが残るくらいにする（0.3 = 3割）。
 * レスバを3往復から10往復（20発言）に増やしたとき、これが無いと全員のHPが0になって、ほぼ毎回引き分けになっていた
 */
export const DAMAGE_SCALE = 0.3;

/**
 * 攻撃側の倍率：論理力・煽り力・ユーモアの合計で決まる（0.9〜1.1）
 * ステータス合計 3 → 0.9、30 → 1.1。
 * ステータスの差が効きすぎると、診断の結果だけで勝負が決まってしまう（全部1の人は、うまく言い返しても勝てない）ので、
 * 幅をせまくして、審判の点数（その発言がうまかったか）で勝負が決まるようにしている
 */
export function attackMultiplier(attacker: Avatar): number {
  const { logic, provoke, humor } = attacker.stats;
  return 0.9 + ((logic + provoke + humor - 3) / 27) * 0.2;
}

/**
 * 防御側のメンタル係数：メンタルが高いほど大きく、ダメージが減る（0.9〜1.1。メンタル 1 → 0.9、10 → 1.1）
 */
export function mentalFactor(defender: Avatar): number {
  return 0.9 + ((defender.stats.mental - 1) / 9) * 0.2;
}

/**
 * ダメージ = 審判の点数（合計 0〜30） × 攻撃側の倍率 ÷ 防御側のメンタル係数 × DAMAGE_SCALE
 */
export function calcDamage(scores: Scores, attacker: Avatar, defender: Avatar): number {
  const total = scores.logic + scores.counter + scores.fun;
  return Math.max(0, Math.round(((total * attackMultiplier(attacker)) / mentalFactor(defender)) * DAMAGE_SCALE));
}

/** 1対1のときの、相手のプレイヤー番号 */
export const opponentOf = (p: PlayerIndex): PlayerIndex => (p === 0 ? 1 : 0);

/** i 番目の発言をする人（人数 count で、順番に回す：0 → 1 → … → count-1 → 0 …） */
export const speakerAt = (i: number, count: number): PlayerIndex => (i % count) as PlayerIndex;

/**
 * 発言の「言い返した相手」を決める。
 * AI が書いた相手（wanted）が、ちゃんとした番号で、自分以外ならそれを使う。
 * おかしければ、直前に話した人（最初の発言なら、次に話す人）にする。
 */
export function pickTarget(wanted: unknown, speaker: PlayerIndex, previous: PlayerIndex | null, count: number): PlayerIndex {
  if (count <= 2) return opponentOf(speaker); // 1対1は、いつも相手
  if (typeof wanted === "number" && Number.isInteger(wanted) && wanted >= 0 && wanted < count && wanted !== speaker) {
    return wanted as PlayerIndex;
  }
  if (previous !== null && previous !== speaker) return previous;
  return ((speaker + 1) % count) as PlayerIndex;
}

/** 発言がダメージを与える相手（前の形で保存されたバトルには target がないので、そのときは1対1の相手） */
const targetOf = (t: Turn): PlayerIndex => t.target ?? opponentOf(t.speaker);

/**
 * 各発言のあとの HP を配列で返す（バトル画面のアニメーション用）。
 * 戻り値の hpAfter[i] は「i 番目の発言が終わった時点の、全員の HP」（[P1のHP, P2のHP, …]）
 */
export function hpTimeline(turns: Turn[], count = 2): number[][] {
  const hp = Array.from({ length: count }, () => MAX_HP);
  return turns.map((t) => {
    const target = targetOf(t);
    hp[target] = Math.max(0, hp[target] - t.damage);
    return [...hp];
  });
}

/** 最後の HP（全員分）。発言がなければ、全員 MAX_HP */
export function finalHp(turns: Turn[], count = 2): number[] {
  return hpTimeline(turns, count).at(-1) ?? Array.from({ length: count }, () => MAX_HP);
}

/** 最終HPから勝者を決める（いちばん多い人が2人以上なら引き分け） */
export function decideWinner(turns: Turn[], count = 2): PlayerIndex | "draw" {
  const last = finalHp(turns, count);
  const best = Math.max(...last);
  const top = last.flatMap((hp, p) => (hp === best ? [p as PlayerIndex] : []));
  return top.length === 1 ? top[0] : "draw";
}

/** 順位（残りHPが多い順の、プレイヤー番号の並び。同じHPなら、先に参加した人が上） */
export function ranking(turns: Turn[], count = 2): PlayerIndex[] {
  const last = finalHp(turns, count);
  return last.map((_, p) => p as PlayerIndex).sort((a, b) => last[b] - last[a] || a - b);
}
