// このファイルは何をするか：
// テストで使う「ダミーの分身」や「ダミーの発言」を手早く作るための関数を置く。
// テスト本体（*.test.ts）を短く読みやすくするためのもの。

import type { Avatar, PlayerIndex, Stats, Turn } from "@/types";

/** 分身を作る。指定しなかったステータスは 5 になる */
export function makeAvatar(stats: Partial<Stats> = {}): Avatar {
  return {
    name: "テスト太郎",
    type: "テストタイプ",
    tone: "ふつう",
    stats: { logic: 5, provoke: 5, mental: 5, humor: 5, ...stats },
    // 診断結果（バトルの計算には使わないので、中身はダミー）
    profile: {
      type: "INTJ",
      scores: { EI: -1, SN: -1, TF: 1, JP: 1 },
      archetype: "理屈屋",
      aggression: "普通",
      resilience: "普通",
      fightingStyle: [],
      weaknesses: [],
    },
  };
}

/** 「speaker が target に damage を与えた」という発言を作る。target を省くと、1対1の相手（0 ⇔ 1） */
export function makeTurn(speaker: PlayerIndex, damage: number, target?: PlayerIndex): Turn {
  const to = target ?? (speaker === 0 ? 1 : 0);
  return { speaker, target: to, damage, text: "テスト発言", comment: "", scores: { logic: 0, counter: 0, fun: 0 } };
}
