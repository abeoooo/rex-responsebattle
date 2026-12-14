// このファイルは何をするか：
// 勝敗表示画面（/winner）。バトル結果から勝者と残りHPを表示する。
// 「もう一回」でトップ画面へ戻る。

"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import Button from "@/components/Button";
import Screen from "@/components/Screen";
import { useGame } from "@/context/GameContext";
import { hpTimeline } from "@/lib/battle";

export default function WinnerPage() {
  const router = useRouter();
  const { battle, loaded, reset } = useGame();

  useEffect(() => {
    if (loaded && !battle) router.replace("/");
  }, [loaded, battle, router]);

  if (!battle) return null;

  const finalHp = hpTimeline(battle.turns).at(-1) ?? [0, 0];
  const isDraw = battle.winner === "draw";
  const winner = isDraw ? null : battle.avatars[battle.winner as 0 | 1];

  const again = () => {
    reset();
    router.push("/");
  };

  return (
    <Screen>
      <div className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
        <p className="text-6xl">{isDraw ? "🤝" : "🏆"}</p>
        {winner ? (
          <>
            <p className="text-zinc-500">WINNER</p>
            <h1 className="text-3xl font-black">{winner.name}</h1>
            <p className="font-bold text-zinc-600">{winner.type}</p>
          </>
        ) : (
          <h1 className="text-3xl font-black">引き分け！</h1>
        )}
        <p className="text-sm text-zinc-500">
          残りHP　{battle.avatars[0].name}：{finalHp[0]} ／ {battle.avatars[1].name}：{finalHp[1]}
        </p>
      </div>
      <Button onClick={again}>もう一回</Button>
    </Screen>
  );
}
