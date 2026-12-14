// このファイルは何をするか：
// トップ画面（/）。タイトルとスタートボタンだけ。押すと前回のデータを消して診断画面へ進む。

"use client";

import { useRouter } from "next/navigation";
import Button from "@/components/Button";
import Screen from "@/components/Screen";
import { useGame } from "@/context/GameContext";

export default function TopPage() {
  const router = useRouter();
  const { reset } = useGame();

  const start = () => {
    reset();
    router.push("/diagnosis");
  };

  return (
    // 外側の div で画面全体に背景グラデーション（紺 → 紫）を敷く
    <div className="min-h-dvh bg-linear-to-b from-slate-950 via-indigo-950 to-purple-900 text-white">
      <Screen>
        <div className="flex flex-1 flex-col items-center justify-center gap-5 text-center">
          <p className="text-7xl drop-shadow-[0_0_20px_rgba(244,63,94,0.6)]">🥊</p>
          {/* 文字にグラデーションをかける：bg-clip-text + text-transparent */}
          <h1 className="bg-linear-to-r from-rose-400 via-orange-300 to-amber-300 bg-clip-text text-5xl font-black tracking-tight text-transparent">
            AI分身レスバ
          </h1>
          <p className="text-sm font-bold tracking-widest text-indigo-300">YOU vs RIVAL</p>
          <p className="leading-relaxed text-indigo-100">
            診断で生まれたあなたの分身が、
            <br />
            相手の分身と口論で勝負！
          </p>
        </div>
        <Button
          onClick={start}
          className="bg-linear-to-r from-rose-500 to-orange-500 text-lg text-white shadow-lg shadow-rose-500/40 active:scale-95"
        >
          スタート
        </Button>
      </Screen>
    </div>
  );
}
