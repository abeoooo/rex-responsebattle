// このファイルは何をするか：
// レスバに出る人（最大4人）ごとの「見分け方」をまとめて置く（@ID・色）。
// バトル画面・勝敗画面・アイコンの部品が、同じ番号の人を同じ @ID・同じ色で出すために使う。
// 計算だけのファイル。画面やデータベースには触らない。

import type { PlayerIndex } from "@/types";

/** レスバに出られる人数の上限（部屋に入れる人数 lib/roomRules.ts の MAX_PLAYERS と同じ） */
export const MAX_FIGHTERS = 4;

/** レスバに出る人の @ID（何番目の人か → @ID） */
export const PLAYER_HANDLES = ["@player1", "@player2", "@player3", "@player4"] as const;

/** 人ごとの色の名前（プレイヤー1 = 赤、2 = 青、3 = 緑、4 = 紫） */
export type PlayerColor = "red" | "blue" | "green" | "purple";
export const PLAYER_COLORS: readonly PlayerColor[] = ["red", "blue", "green", "purple"];

/** 色の名前 → アイコンの丸の色（Tailwind のクラス）。バトル画面（黒い背景）用 */
export const PLAYER_BG: Record<PlayerColor, string> = {
  red: "bg-[#f4212e]",
  blue: "bg-[#1d9bf0]",
  green: "bg-[#00ba7c]",
  purple: "bg-[#7856ff]",
};

/** 色の名前 → プロフィールの上の帯の色（Tailwind のクラス） */
export const PLAYER_BANNER: Record<PlayerColor, string> = {
  red: "bg-gradient-to-r from-[#f4212e] to-[#7a1017]",
  blue: "bg-gradient-to-r from-[#1d9bf0] to-[#0b4a75]",
  green: "bg-gradient-to-r from-[#00ba7c] to-[#00563a]",
  purple: "bg-gradient-to-r from-[#7856ff] to-[#33236e]",
};

/** その番号の人の色の名前 */
export const colorOf = (p: PlayerIndex): PlayerColor => PLAYER_COLORS[p % PLAYER_COLORS.length];

/** @ID が、レスバに出る人のものなら、その番号を返す（ちがえば null） */
export function playerOfHandle(handle: string | undefined): PlayerIndex | null {
  const p = (PLAYER_HANDLES as readonly string[]).indexOf(handle ?? "");
  return p >= 0 ? (p as PlayerIndex) : null;
}
