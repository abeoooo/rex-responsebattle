// このファイルは何をするか：
// 「見るだけ」の人（観客）の待ち画面（/watch?room=部屋コード）。診断はせず、会場の画面で始まるのを待つ。
// 部屋の入口（/join）から、満員のとき・もう始まっているとき・「見るだけにする」を押したときに来る。
// 1秒ごとに部屋を見に行き、会場の画面で始まったら（レスバができる前でも）、同じ画面（/battle）へ移る。
// もうレスバが終わっていたら（投票の時間に QR を読んだ人）、そのまま勝敗画面（/winner）へ進んで投票できるようにする。
//
// ※ レスバ（口論バトル）のことは、始まるまで内緒なので、画面に出す文言に「分身」「レスバ」「バトル」などを入れないこと。

"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import Screen from "@/components/Screen";
import { useGame } from "@/context/GameContext";
import { normalizeRoomCode } from "@/lib/roomRules";
import { fetchRoomProgress, setJoinedRoomCode, setWatchRoomCode } from "@/lib/roomClient";
import { turnDueAt } from "@/lib/sharedBattle";

const WATCH_INTERVAL_MS = 1000; // 会場の画面で始まったかを見に行く間隔

/** useSyncExternalStore 用。URL はこの画面を開いているあいだは変わらないので、見張らなくてよい */
const noSubscribe = () => () => {};

export default function WatchPage() {
  const router = useRouter();
  const game = useGame();
  const gameRef = useRef(game); // 見に行く処理の中から、いちばん新しい関数を使うため
  useEffect(() => {
    gameRef.current = game;
  });
  // URL の部屋コード。ブラウザで開くまではわからない（undefined）。おかしなコードなら null
  const code = useSyncExternalStore(
    noSubscribe,
    () => normalizeRoomCode(new URLSearchParams(window.location.search).get("room") ?? ""),
    () => undefined,
  );
  const error = code === null ? "部屋コードがありません。会場の画面の QR コードを読み取ってください。" : null;

  useEffect(() => {
    if (!code) return;
    setJoinedRoomCode(null); // 見るだけなので、診断の結果を部屋に送らない

    let moved = false;
    const check = () => {
      fetchRoomProgress(code)
        .then(({ watched, pending }) => {
          if ((!watched && !pending) || moved) return;
          moved = true;
          clearInterval(timer);
          const { setAvatars, setOpening, setBattle } = gameRef.current;
          setWatchRoomCode(code); // この部屋の PC の進み具合に合わせて見る
          if (!watched) {
            // まだレスバができていない：出る人と最初のつぶやきだけ持って移り、バトル画面で届くのを待つ
            setAvatars(pending!.avatars);
            setOpening(pending!.opening);
            setBattle(null);
            router.push("/battle");
            return;
          }
          const { shared, threadAt } = watched;
          setAvatars(shared.battle.avatars);
          setOpening(shared.opening);
          setBattle(shared.battle);
          // 最後の発言がもう出ていれば、勝敗画面（投票）へ。まだなら、最初から同じ画面で見る
          const lastAt = turnDueAt(shared.battle.turns.length - 1, threadAt);
          router.push(lastAt !== null && Date.now() >= lastAt ? "/winner" : "/battle");
        })
        .catch(() => {}); // 一時的な通信エラーは無視して、次の回でやり直す
    };
    const timer = setInterval(check, WATCH_INTERVAL_MS);
    check();
    return () => clearInterval(timer);
  }, [code, router]);

  return (
    <div className="min-h-dvh bg-white text-zinc-900 dark:bg-black dark:text-white">
      <Screen>
        <div className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
          {error ? (
            <>
              <p className="text-5xl">🚪</p>
              <p className="text-lg font-bold">{error}</p>
            </>
          ) : (
            <>
              <p className="animate-pulse text-5xl">👀</p>
              <p className="text-xl font-black">見る側で参加しました</p>
              <p className="leading-relaxed text-zinc-600 dark:text-zinc-300">
                会場の画面で始まったら、
                <br />
                このスマホにも自動で出ます。
              </p>
              <p className="text-sm text-zinc-500">この画面を開いたまま待っていてね</p>
            </>
          )}
        </div>
      </Screen>
    </div>
  );
}
