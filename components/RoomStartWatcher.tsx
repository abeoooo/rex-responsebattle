"use client";
// このファイルは何をするか：
// Disstter の「見るだけモード」（lib/browseMode.ts）で待っているスマホを、会場でレスバが始まったら結果画面（/result）へ戻す部品。
// 画面には何も出さない。置いておくだけで、1秒ごとに部屋の進み具合を見に行く。
// 結果画面は、始まったのを見つけると、いつもどおりレスバ画面へ移る（app/result/page.tsx）。乗り遅れないようにするため。
//
// 動くのは、次の両方に当てはまるときだけ（どちらかが違えば、何もしない）：
//   ・URL に ?browse=1 が付いている（見るだけモードの画面か、そこから開いた掲示板）
//   ・このタブが、QR コードから部屋に入っている（PC の待機画面から開いた人は、戻る先が無いので何もしない）
// レスバ画面（/battle）と掲示板（/thread）に置いてある。

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { isBrowseSearch } from "@/lib/browseMode";
import { fetchRoomProgress, getJoinedRoomCode } from "@/lib/roomClient";

/** 部屋の進み具合を見に行く間隔（ミリ秒） */
const POLL_MS = 1000;

export default function RoomStartWatcher() {
  const router = useRouter();

  useEffect(() => {
    const code = getJoinedRoomCode();
    if (!code || !isBrowseSearch(window.location.search)) return;
    let moved = false;
    const timer = setInterval(() => {
      fetchRoomProgress(code)
        .then(({ watched, pending }) => {
          if ((!watched && !pending) || moved) return;
          moved = true;
          clearInterval(timer);
          router.replace("/result");
        })
        .catch(() => {}); // 一時的な通信エラーは無視して、次の回でやり直す
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [router]);

  return null;
}
