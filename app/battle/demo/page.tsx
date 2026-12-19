// このファイルは何をするか：
// バトル画面の見た目を確認するためのページ（/battle/demo）。
// 診断をしなくても、見本の分身2体をセットして、すぐにバトル画面（/battle）へ進む。
// スマホから部屋に分身を送る仕組みができるまでの、開発用の近道。

"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import Screen from "@/components/Screen";
import { useGame } from "@/context/GameContext";
import type { Avatar } from "@/types";

// 見本の分身2体
const DEMO_AVATARS: [Avatar, Avatar] = [
  {
    name: "たろう",
    type: "理屈屋タイプ",
    tone: "冷静で理屈っぽい敬語。相手の矛盾をすぐ指摘する",
    stats: { logic: 8, provoke: 4, mental: 6, humor: 3 },
    profile: {
      type: "INTJ",
      scores: { EI: -5, SN: 4, TF: 7, JP: 3 },
      archetype: "理屈屋",
      aggression: "普通",
      resilience: "鉄メンタル",
      fightingStyle: ["論理で詰める"],
      weaknesses: ["ノリについていけない"],
    },
  },
  {
    name: "はなこ",
    type: "お笑いタイプ",
    tone: "関西弁でノリがいい。ツッコミとボケで笑いを取りにいく",
    stats: { logic: 4, provoke: 7, mental: 5, humor: 9 },
    profile: {
      type: "ENFP",
      scores: { EI: 6, SN: 5, TF: -4, JP: -6 },
      archetype: "お調子者",
      aggression: "挑発的",
      resilience: "普通",
      fightingStyle: ["笑いで流れを奪う"],
      weaknesses: ["理詰めに弱い"],
    },
  },
];

export default function BattleDemoPage() {
  const router = useRouter();
  const { loaded, setAvatars, setBattle } = useGame();
  const done = useRef(false); // 1回だけ実行するための印

  useEffect(() => {
    if (!loaded || done.current) return;
    done.current = true;
    setBattle(null); // 前のバトル結果を消して、新しくレスバを作らせる
    setAvatars(DEMO_AVATARS);
    router.replace("/battle");
  }, [loaded, setAvatars, setBattle, router]);

  return (
    <div className="min-h-dvh bg-black text-white">
      <Screen>
        <p className="text-center text-zinc-400">見本の分身でバトルを準備中…</p>
      </Screen>
    </div>
  );
}
