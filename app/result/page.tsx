// このファイルは何をするか：
// 分身の紹介画面（/result）。2体の分身の名前・タイプ・ステータス・口調をカードで表示する。
// 「バトル開始」でバトル画面（/battle）へ進む。

"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import Screen from "@/components/Screen";
import { useGame } from "@/context/GameContext";
import { STAT_LABELS } from "@/data/questions";
import type { Avatar, Stats } from "@/types";

// プレイヤーごとの色（カードの丸とステータスのバー）
const COLORS = [
  { circleA: "bg-rose-500", circleB: "bg-violet-500", bar: "bg-rose-400" }, // プレイヤー1
  { circleA: "bg-sky-500", circleB: "bg-violet-500", bar: "bg-sky-400" }, // プレイヤー2
];

export default function ResultPage() {
  const router = useRouter();
  const { avatars, loaded, setBattle } = useGame();

  // 分身がいない（直接URLを開いた等）ならトップへ戻す
  useEffect(() => {
    if (loaded && !avatars) router.replace("/");
  }, [loaded, avatars, router]);

  if (!avatars) return null;

  const goBattle = () => {
    setBattle(null); // 前のバトル結果を消す
    router.push("/battle");
  };

  return (
    <div className="min-h-dvh bg-black text-white">
      <Screen>
        <div className="space-y-1">
          <h1 className="text-2xl font-black">診断結果</h1>
          <p className="text-sm text-zinc-500">2人の分身が誕生しました。</p>
        </div>
        <AvatarCard avatar={avatars[0]} playerNumber={1} colors={COLORS[0]} />
        <p className="text-center text-2xl font-black tracking-widest text-zinc-600">VS</p>
        <AvatarCard avatar={avatars[1]} playerNumber={2} colors={COLORS[1]} />
        <button
          onClick={goBattle}
          className="w-full rounded-full bg-white py-4 font-bold text-black active:bg-zinc-300"
        >
          バトル開始！
        </button>
      </Screen>
    </div>
  );
}

function AvatarCard({
  avatar,
  playerNumber,
  colors,
}: {
  avatar: Avatar;
  playerNumber: number;
  colors: (typeof COLORS)[number];
}) {
  return (
    <div className="overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900">
      {/* 上半分：丸を重ねた飾りと、大きなタイプ名 */}
      <div className="relative flex h-44 items-center justify-center overflow-hidden">
        <div className={`absolute -top-16 -left-10 size-48 rounded-full ${colors.circleA}`} />
        <div className={`absolute -right-12 -bottom-20 size-44 rounded-full ${colors.circleB}`} />
        <p className="relative text-5xl font-black tracking-tight drop-shadow-lg">
          {avatar.type.replace("タイプ", "")}
        </p>
        <p className="absolute top-3 right-4 text-xs font-bold tracking-[0.3em] text-white/80">
          PLAYER {playerNumber}
        </p>
      </div>

      {/* 下半分：名前・ステータス・口調 */}
      <div className="space-y-4 p-4">
        <div>
          <p className="text-lg font-bold">{avatar.name} の分身</p>
          <p className="text-sm text-zinc-500">{avatar.type}</p>
        </div>
        <ul className="space-y-2">
          {(Object.keys(STAT_LABELS) as (keyof Stats)[]).map((key) => (
            <li key={key} className="flex items-center gap-3 text-sm">
              <span className="w-16 text-zinc-300">{STAT_LABELS[key]}</span>
              <div className="h-1.5 flex-1 rounded-full bg-zinc-800">
                <div className={`h-full rounded-full ${colors.bar}`} style={{ width: `${avatar.stats[key] * 10}%` }} />
              </div>
              <span className="w-6 text-right font-bold">{avatar.stats[key]}</span>
            </li>
          ))}
        </ul>
        <p className="border-t border-zinc-800 pt-3 text-sm leading-relaxed text-zinc-400">口調：{avatar.tone}</p>
      </div>
    </div>
  );
}
