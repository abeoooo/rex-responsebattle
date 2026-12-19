// このファイルは何をするか：
// トレンドのワードを押したときに開く「検索結果」の画面の中身。
// タブ（話題のポスト／最新／ユーザー）を切り替えて、そのワードの投稿や、投稿した人を見られる。
// 投稿そのものは app/battle/page.tsx で作って渡す。

"use client";

import { useState, type ReactNode } from "react";
import FollowButton from "@/components/FollowButton";
import UserIcon from "@/components/UserIcon";

export type SearchUser = { name: string; handle: string; icon: string; iconUrl?: string; color?: string; bio?: string; onClick: () => void };

type SearchTab = "top" | "latest" | "users";
const SEARCH_TABS: { key: SearchTab; label: string }[] = [
  { key: "top", label: "話題のポスト" },
  { key: "latest", label: "最新" },
  { key: "users", label: "ユーザー" },
];

export default function SearchPanel({
  top,
  latest,
  users,
}: {
  top: ReactNode[]; // 話題のポスト（いいねが多い順）
  latest: ReactNode[]; // 最新（新しい順）
  users: SearchUser[]; // このワードで投稿した人
}) {
  const [tab, setTab] = useState<SearchTab>("top");

  return (
    <>
      <nav className="grid grid-cols-3 border-b border-[#2f3336] text-[15px]">
        {SEARCH_TABS.map((t) => (
          <button key={t.key} onClick={() => setTab(t.key)} className="flex justify-center py-4 active:bg-[#181818]">
            <span className={`relative whitespace-nowrap ${tab === t.key ? "font-bold text-[#e7e9ea]" : "text-[#71767b]"}`}>
              {t.label}
              {tab === t.key && <span className="absolute -bottom-4 left-0 h-1 w-full rounded-full bg-[#1d9bf0]" />}
            </span>
          </button>
        ))}
      </nav>

      {tab === "top" && top}
      {tab === "latest" && latest}
      {tab === "users" &&
        users.map((u) => (
          <div key={u.handle} onClick={u.onClick} className="flex cursor-pointer gap-3 px-4 py-3 active:bg-[#080808]">
            <UserIcon handle={u.handle} icon={u.icon} color={u.color} />
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 leading-5">
                  <p className="truncate text-[15px] font-bold">{u.name}</p>
                  <p className="truncate text-[15px] text-[#71767b]">{u.handle}</p>
                </div>
                <FollowButton handle={u.handle} />
              </div>
              {u.bio && <p className="mt-1 text-[15px] leading-5">{u.bio}</p>}
            </div>
          </div>
        ))}
    </>
  );
}
