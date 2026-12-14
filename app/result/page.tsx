// このファイルは何をするか：
// 分身の紹介画面（/result）。2体の分身の名前・タイプ・ステータス・口調を表示する。
// 「バトル開始」でバトル画面（/battle）へ進む。

"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import Button from "@/components/Button";
import Screen from "@/components/Screen";
import { useGame } from "@/context/GameContext";
import { STAT_LABELS } from "@/data/questions";
import type { Avatar, Stats } from "@/types";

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
    <Screen>
      <h1 className="text-center text-2xl font-black">分身が誕生！</h1>
      <AvatarCard avatar={avatars[0]} label="プレイヤー1" color="border-rose-400" />
      <p className="text-center text-xl font-black">VS</p>
      <AvatarCard avatar={avatars[1]} label="プレイヤー2" color="border-sky-400" />
      <Button onClick={goBattle}>バトル開始！</Button>
    </Screen>
  );
}

function AvatarCard({ avatar, label, color }: { avatar: Avatar; label: string; color: string }) {
  return (
    <div className={`rounded-2xl border-2 ${color} bg-white p-4`}>
      <p className="text-xs text-zinc-500">{label}</p>
      <p className="text-lg font-bold">{avatar.name}</p>
      <p className="mb-3 text-sm font-bold text-zinc-600">{avatar.type}</p>
      <ul className="space-y-1">
        {(Object.keys(STAT_LABELS) as (keyof Stats)[]).map((key) => (
          <li key={key} className="flex items-center gap-2 text-sm">
            <span className="w-16">{STAT_LABELS[key]}</span>
            <div className="h-2 flex-1 rounded-full bg-zinc-200">
              <div className="h-full rounded-full bg-zinc-800" style={{ width: `${avatar.stats[key] * 10}%` }} />
            </div>
            <span className="w-6 text-right">{avatar.stats[key]}</span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-zinc-500">口調：{avatar.tone}</p>
    </div>
  );
}
