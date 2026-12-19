// このファイルは何をするか：
// スマホの入口（/join?room=部屋コード）。PC の待機画面の QR コードを読むと、ここが開く。
// 部屋に入れるかを確かめて、部屋コードを覚えてから、トップ画面（/）へ進む。
// 入れないとき（部屋がない・満員・もう始まっている）は、理由を表示する。
//
// ※ レスバ（口論バトル）のことは内緒なので、画面に出す文言に「分身」「レスバ」「バトル」などを入れないこと。

"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Screen from "@/components/Screen";
import { fetchRoom, setJoinedRoomCode } from "@/lib/roomClient";

export default function JoinPage() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const checked = useRef(false);

  useEffect(() => {
    if (checked.current) return;
    checked.current = true; // 二重に確かめないようにする

    const check = async () => {
      setJoinedRoomCode(null); // 前に入った部屋を覚えたままにしない（入れなかったときに古い部屋へ送らないため）
      const code = new URLSearchParams(window.location.search).get("room");
      if (!code) {
        setError("部屋コードがありません。PC の画面の QR コードを読み取ってください。");
        return;
      }
      try {
        const room = await fetchRoom(code);
        if (room.status !== "waiting") {
          setError("この部屋は、もう締め切られました。");
        } else if (room.participants.length >= room.maxPlayers) {
          setError("この部屋は満員です。");
        } else {
          setJoinedRoomCode(room.code);
          router.replace("/");
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : "エラーが発生しました");
      }
    };
    check();
  }, [router]);

  return (
    <div className="min-h-dvh bg-black text-white">
      <Screen>
        <div className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
          {error ? (
            <>
              <p className="text-5xl">🚪</p>
              <p className="text-lg font-bold">{error}</p>
              <p className="text-sm text-zinc-400">PC の画面をもう一度確認してください。</p>
            </>
          ) : (
            <>
              <p className="animate-pulse text-5xl">🚪</p>
              <p className="font-bold">部屋に入っています…</p>
            </>
          )}
        </div>
      </Screen>
    </div>
  );
}
