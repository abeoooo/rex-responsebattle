// このファイルは何をするか：
// バトル画面（/battle）。/api/battle を呼んでレスバを受け取り、
// 発言を1つずつ表示しながら HPバー・返信スレッド風の発言・審判コメントを更新する。
// バトル中は背景を黒にしている（DarkScreen）。
// 全部終わったら「結果を見る」で勝敗画面（/winner）へ進む。

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Button from "@/components/Button";
import HpBar from "@/components/HpBar";
import Screen from "@/components/Screen";
import ReplyPost from "@/components/ReplyPost";
import { useGame } from "@/context/GameContext";
import { MAX_HP, hpTimeline } from "@/lib/battle";
import type { Battle } from "@/types";
import type { ReactNode } from "react";

const TURN_INTERVAL_MS = 2500; // 次の発言を出すまでの時間

// バトル画面用の黒背景。画面の横幅いっぱいを黒くして、中身はいつもの Screen に入れる
function DarkScreen({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-black text-white">
      <Screen>{children}</Screen>
    </div>
  );
}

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
      <DarkScreen>
        <p className="text-center text-rose-400">{error}</p>
        <Button variant="secondary" onClick={fetchBattle}>
          もう一度
        </Button>
      </DarkScreen>
    );
  }

  // ===== 読み込み中 =====
  if (!battle) {
    return (
      <DarkScreen>
        <div className="flex flex-1 flex-col items-center justify-center gap-3">
          <p className="animate-pulse text-5xl">💬</p>
          <p className="font-bold">分身たちが口論の準備中…</p>
        </div>
      </DarkScreen>
    );
  }

  // ===== バトル表示 =====
  const hp = shown === 0 ? [MAX_HP, MAX_HP] : hpTimeline(battle.turns)[shown - 1];
  const visibleTurns = battle.turns.slice(0, shown);
  const latest = visibleTurns.at(-1);
  const finished = shown >= battle.turns.length;

  return (
    <DarkScreen>
      <div className="flex flex-col gap-2">
        <HpBar name={avatars[0].name} hp={hp[0]} color="red" />
        <HpBar name={avatars[1].name} hp={hp[1]} color="blue" />
      </div>

      {/* 発言を返信スレッド風に並べる（2つ目以降は、ひとつ前の発言への返信として表示） */}
      <div className="flex flex-1 flex-col border-t border-zinc-800 pt-4">
        {visibleTurns.map((t, i) => (
          <ReplyPost
            key={i}
            name={avatars[t.speaker].name}
            type={avatars[t.speaker].type}
            replyTo={i === 0 ? null : avatars[visibleTurns[i - 1].speaker].name}
            text={t.text}
            color={t.speaker === 0 ? "red" : "blue"}
            damage={t.damage}
            fun={t.scores.fun}
            isLast={i === visibleTurns.length - 1}
          />
        ))}
      </div>

      {latest && (
        <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-3 text-sm">
          <p className="font-bold">👨‍⚖️ 審判：{latest.comment}</p>
          <p className="text-xs text-zinc-400">
            論理 {latest.scores.logic} / 反論 {latest.scores.counter} / 面白さ {latest.scores.fun} →{" "}
            <span className="font-bold text-rose-400">{latest.damage} ダメージ！</span>
          </p>
        </div>
      )}

      {finished && (
        <Button variant="secondary" onClick={() => router.push("/winner")}>
          結果を見る
        </Button>
      )}
    </DarkScreen>
  );
}
