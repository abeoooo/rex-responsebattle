// このファイルは何をするか：
// 「フォロー」ボタン。押すと「フォロー中」になり、もう一度押すとフォローが外れる。
// フォロー中のボタンにマウスを乗せると、赤い「フォロー解除」になる（SNSと同じ動き）。
// だれをフォローしているかは components/PostInteractions.tsx で、画面全体で共有している。
// ボタンの幅は、どの文字（フォロー／フォロー中／フォロー解除）でも同じにしてある（幅が変わると、押したときに画面がガクッと動くため）。

"use client";

import { useState } from "react";
import { useInteractions } from "@/components/PostInteractions";
import { tl, useLang } from "@/lib/settings";

export default function FollowButton({ handle }: { handle: string }) {
  const ctx = useInteractions();
  const on = !!ctx?.following(handle);
  const [hover, setHover] = useState(false);
  const lang = useLang();

  return (
    <button
      onClick={(e) => {
        e.stopPropagation(); // ボタンを押しても、プロフィールは開かない
        ctx?.toggleFollow(handle);
      }}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      className={`w-[124px] shrink-0 rounded-full px-4 py-1.5 text-center text-[14px] font-bold ${
        on
          ? "follow-on border" // フォロー中の色は components/ThemeStyle.tsx（ダーク：白ボタン・黒文字 ／ ライト：黒ボタン・白文字）
          : "border border-transparent bg-[#eff3f4] text-[#0f1419] hover:bg-[#d7dbdc]" // 枠線の太さをそろえて、高さが変わらないようにする
      }`}
    >
      {on ? (hover ? tl(lang, "フォロー解除") : tl(lang, "フォロー中")) : tl(lang, "フォロー")}
    </button>
  );
}
