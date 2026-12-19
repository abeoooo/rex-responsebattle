"use client";

// このファイルは何をするか：
// トレンドの右にある「⋯（三点リーダー）」と、そのすぐ近くに出る小さなメニューの部品。
// 「このコンテンツは不適切だ」「このコンテンツに興味はない」のどちらか（低評価）を選べる。
// メニューは三点リーダーの下に出す（画面の下からは出さない）。
// 選んだ内容はこの画面の中だけで覚える（サーバーには送らない）。
// 使う側（DesktopSidebars.tsx の RightSidebar、SnsPanels.tsx の TrendsPanel）は、トレンドの行に TrendMenuButton を置くだけ。

import { useRef, useState, type MouseEvent } from "react";
import type { Trend } from "@/components/timelineFillers";
import { tl, useLang } from "@/lib/settings";

/** 低評価の種類（不適切・興味がない） */
type TrendFeedback = "inappropriate" | "notInterested";

const FEEDBACK_ITEMS: { key: TrendFeedback; icon: string; label: string; done: string }[] = [
  { key: "inappropriate", icon: "🚫", label: "このコンテンツは不適切だ", done: "不適切だと伝えました（ありがとうございます）" },
  { key: "notInterested", icon: "🙈", label: "このコンテンツに興味はない", done: "興味がないと伝えました（ありがとうございます）" },
];

/** トレンドの「⋯」ボタン。押すと、その下に小さなメニューを出す（押しても、ワードの検索結果には進まない） */
export function TrendMenuButton({ trend }: { trend: Trend }) {
  const lang = useLang();
  const btnRef = useRef<HTMLButtonElement>(null);
  // メニューを出す位置（画面の中の座標）。null のときは閉じている
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);
  // 選んだ低評価（一度選んだら、もう選べない。「ありがとうございます」を出す）
  const [feedback, setFeedback] = useState<TrendFeedback>();

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        aria-label="トレンドの操作"
        aria-expanded={pos !== null}
        onClick={(e: MouseEvent) => {
          e.stopPropagation();
          const r = btnRef.current?.getBoundingClientRect();
          if (r) setPos({ top: r.bottom + 4, right: window.innerWidth - r.right });
        }}
        className="shrink-0 px-1 text-[#71767b] active:opacity-60"
      >
        ⋯
      </button>

      {pos && (
        <>
          {/* 透明な幕：メニューの外を押すと閉じる */}
          <div
            className="fixed inset-0 z-40"
            onClick={(e) => {
              e.stopPropagation();
              setPos(null);
            }}
          />
          <div
            role="menu"
            className="menu-auto fixed z-50 w-[270px] overflow-hidden rounded-2xl border border-[#cfd9de] bg-[#16181c] py-2 shadow-[0_0_15px_rgba(255,255,255,0.2)]"
            style={{ top: pos.top, right: pos.right }}
            onClick={(e) => e.stopPropagation()}
          >
            <p className="truncate px-4 pb-1 pt-1 text-[13px] text-[#71767b]">{trend.name}</p>
            {FEEDBACK_ITEMS.map((f) => (
              <button
                key={f.key}
                type="button"
                role="menuitem"
                disabled={feedback !== undefined}
                onClick={() => setFeedback(f.key)}
                className="flex w-full items-center gap-3 px-4 py-3 text-left text-[15px] text-[#e7e9ea] hover:bg-[#080808] disabled:opacity-60"
              >
                <span>{f.icon}</span>
                <span className="min-w-0">{feedback === f.key ? tl(lang, f.done) : tl(lang, f.label)}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </>
  );
}
