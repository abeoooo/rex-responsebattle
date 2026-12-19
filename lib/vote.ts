// このファイルは何をするか：
// レスバが終わったあとの「投票」のルールを置く（いつまで投票できるか・票から勝者を決める・送られてきた票のチェック）。
// 勝敗は、みんなの票で決める。AI の採点（HP）は、レスバ中の見せ場と、同票のときの決め手に使う。
//   ・いちばん票が多い人が勝ち
//   ・いちばん票が多い人が2人以上 → その中で、残りHPがいちばん多い人が勝ち（それも同じなら引き分け）
//   ・1票も入らなかった → 今までどおり、残りHPで決める（lib/battle.ts の decideWinner と同じ）
// 投票できるのは、最後の発言が出てから VOTE_DURATION_MS のあいだ。PC の「今すぐ結果発表」で早く締め切ることもできる。
// データベースには触らない、計算だけのファイル（テストしやすいように）。保存は lib/roomStore.ts。

import { decideWinner, finalHp } from "./battle.ts";
import { TURN_INTERVAL_MS } from "./sharedBattle.ts";
import type { PlayerIndex, Turn } from "@/types";

/** 最後の発言が出てから、投票を締め切るまでの時間 */
export const VOTE_DURATION_MS = 60_000; // 発言を読み返しながら投票できるように、長めにとる

/** 勝者の決まり方。votes = 票の数、votes_hp = 同票だったので残りHP、hp = 票がなかったので残りHP */
export type VoteReason = "votes" | "votes_hp" | "hp";

/** 投票の結果 */
export type VoteResult = {
  winner: PlayerIndex | "draw";
  reason: VoteReason;
};

/**
 * 投票の締め切り時刻（サーバーの時計）。最後の発言が出た時刻 + VOTE_DURATION_MS。
 * PC がまだスレッドを開いていない（threadAt が null）ときは、まだ決まらないので null
 */
export function voteDeadline(threadAt: number | null, turnCount: number): number | null {
  if (threadAt === null) return null;
  return threadAt + Math.max(0, turnCount - 1) * TURN_INTERVAL_MS + VOTE_DURATION_MS;
}

/** 投票が締め切られているか。PC が締め切った（closedAt がある）か、締め切り時刻を過ぎていたら true */
export function isVoteClosed(closedAt: number | null, deadline: number | null, now: number): boolean {
  if (closedAt !== null) return true;
  return deadline !== null && now >= deadline;
}

/** 票を、プレイヤーごとの数にまとめる（範囲外の番号は数えない） */
export function countVotes(choices: number[], playerCount: number): number[] {
  const counts = Array.from({ length: playerCount }, () => 0);
  for (const c of choices) {
    if (Number.isInteger(c) && c >= 0 && c < playerCount) counts[c] += 1;
  }
  return counts;
}

/** 票の数と、AI の採点（発言の一覧）から勝者を決める */
export function decideVoteWinner(counts: number[], turns: Turn[]): VoteResult {
  const count = counts.length;
  const total = counts.reduce((sum, n) => sum + n, 0);
  if (total === 0) return { winner: decideWinner(turns, count), reason: "hp" };

  const best = Math.max(...counts);
  const top = counts.flatMap((n, p) => (n === best ? [p as PlayerIndex] : []));
  if (top.length === 1) return { winner: top[0], reason: "votes" };

  // 同票：その中で残りHPがいちばん多い人
  const hp = finalHp(turns, count);
  const bestHp = Math.max(...top.map((p) => hp[p]));
  const topHp = top.filter((p) => hp[p] === bestHp);
  return { winner: topHp.length === 1 ? topHp[0] : "draw", reason: "votes_hp" };
}

/** 順位（票が多い順。同じ票なら残りHPが多い順、それも同じなら先に参加した人が上） */
export function voteRanking(counts: number[], turns: Turn[]): PlayerIndex[] {
  const hp = finalHp(turns, counts.length);
  return counts.map((_, p) => p as PlayerIndex).sort((a, b) => counts[b] - counts[a] || hp[b] - hp[a] || a - b);
}

// ===== 送られてきた票のチェック =====

/** 投票する人の番号（端末ごとに作る、ランダムな文字）。英数字とハイフンで 8〜64 文字 */
export function parseVoterId(input: unknown): string | null {
  return typeof input === "string" && /^[A-Za-z0-9-]{8,64}$/.test(input) ? input : null;
}

/** 選んだプレイヤーの番号。0 〜 人数-1 の整数だけ通す */
export function parseChoice(input: unknown, playerCount: number): PlayerIndex | null {
  return typeof input === "number" && Number.isInteger(input) && input >= 0 && input < playerCount ? (input as PlayerIndex) : null;
}
