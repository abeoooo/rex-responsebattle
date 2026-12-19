// このファイルは何をするか：
// 「フォロー」ボタン。押すと「フォロー中」になり、もう一度押すとフォローが外れる。
// フォロー中のボタンにマウスを乗せると、赤い「フォロー解除」になる（SNSと同じ動き）。
// だれをフォローしているかは components/PostInteractions.tsx で、画面全体で共有している。

"use client";

import { useState } from "react";
import { useInteractions } from "@/components/PostInteractions";

export default function FollowButton({ handle }: { handle: string }) {
  const ctx = useInteractions();
  const on = !!ctx?.following(handle);
  const [hover, setHover] = useState(false);

  return (
    <button
      onClick={(e) => {
        e.stopPropagation(); // ボタンを押しても、プロフィールは開かない
        ctx?.toggleFollow(handle);
      }}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      className={`min-w-[88px] shrink-0 rounded-full px-4 py-1.5 text-[14px] font-bold ${
        on
          ? "border border-[#536471] text-[#e7e9ea] hover:border-[#67070f] hover:bg-[#f4212e]/10 hover:text-[#f4212e]"
          : "bg-[#eff3f4] text-[#0f1419] hover:bg-[#d7dbdc]"
      }`}
    >
      {on ? (hover ? "フォロー解除" : "フォロー中") : "フォロー"}
    </button>
  );
}
