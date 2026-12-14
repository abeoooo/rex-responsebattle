// このファイルは何をするか：
// バトル画面（/battle）。/api/battle を呼んでレスバを受け取り、
// 発言を1つずつ表示しながら HPバー・吹き出し・審判コメントを更新する。
// 全部終わったら「結果を見る」で勝敗画面（/winner）へ進む。

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Button from "@/components/Button";
import HpBar from "@/components/HpBar";
import Screen from "@/components/Screen";
import SpeechBubble from "@/components/SpeechBubble";
import { useGame } from "@/context/GameContext";
import { MAX_HP, hpTimeline } from "@/lib/battle";
import type { Battle } from "@/types";

const TURN_INTERVAL_MS = 2500; // 次の発言を出すまでの時間

export default function BattlePage() {
  const router = useRouter();
  const { avatars, battle, loaded, setBattle } = useGame();
  const [error, setError] = useState<string | null>(null);
  const [shown, setShown] = useState(0); // 表示済みの発言数
  const requested = useRef(false);

  // バトルを API から取得
  const fetchBattle = useCallback(async () => {
    if (!avatars) return;
    setError(null);
    try {
      const res = await fetch("/api/battle", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ avatars }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "エラーが発生しました");
      setBattle(data as Battle);
    } catch (e) {
      setError(e instanceof Error ? e.message : "エラーが発生しました");
    }
  }, [avatars, setBattle]);

  useEffect(() => {
    if (!loaded) return;
    if (!avatars) {
      router.replace("/");
      return;
    }
    if (!battle && !requested.current) {
      requested.current = true; // 二重に呼ばないようにする
      fetchBattle();
    }
  }, [loaded, avatars, battle, fetchBattle, router]);

  // 発言を1つずつ表示
  useEffect(() => {
    if (!battle || shown >= battle.turns.length) return;
    const timer = setTimeout(() => setShown((n) => n + 1), shown === 0 ? 500 : TURN_INTERVAL_MS);
    return () => clearTimeout(timer);
  }, [battle, shown]);

  if (!avatars) return null;

  // ===== エラー =====
  if (error) {
    return (
      <Screen>
        <p className="text-center text-rose-600">{error}</p>
        <Button onClick={fetchBattle}>もう一度</Button>
      </Screen>
    );
  }

  // ===== 読み込み中 =====
  if (!battle) {
    return (
      <Screen>
        <div className="flex flex-1 flex-col items-center justify-center gap-3">
          <p className="animate-pulse text-5xl">💬</p>
          <p className="font-bold">分身たちが口論の準備中…</p>
        </div>
      </Screen>
    );
  }

  // ===== バトル表示 =====
  const hp = shown === 0 ? [MAX_HP, MAX_HP] : hpTimeline(battle.turns)[shown - 1];
  const visibleTurns = battle.turns.slice(0, shown);
  const latest = visibleTurns.at(-1);
  const finished = shown >= battle.turns.length;

  return (
    <Screen>
      <div className="flex flex-col gap-2">
        <HpBar name={avatars[0].name} hp={hp[0]} color="red" />
        <HpBar name={avatars[1].name} hp={hp[1]} color="blue" />
      </div>

      <div className="flex flex-1 flex-col gap-3">
        {visibleTurns.map((t, i) => (
          <SpeechBubble
            key={i}
            name={avatars[t.speaker].name}
            text={t.text}
            side={t.speaker === 0 ? "left" : "right"}
          />
        ))}
      </div>

      {latest && (
        <div className="rounded-xl bg-amber-50 p-3 text-sm">
          <p className="font-bold">👨‍⚖️ 審判：{latest.comment}</p>
          <p className="text-xs text-zinc-600">
            論理 {latest.scores.logic} / 反論 {latest.scores.counter} / 面白さ {latest.scores.fun} →{" "}
            <span className="font-bold text-rose-600">{latest.damage} ダメージ！</span>
          </p>
        </div>
      )}

      {finished && <Button onClick={() => router.push("/winner")}>結果を見る</Button>}
    </Screen>
  );
}
