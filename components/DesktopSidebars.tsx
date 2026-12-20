// このファイルは何をするか：
// バトル画面をパソコンで見たときだけ出す、左右の列（SNSのパソコン版の見た目）。
//   LeftSidebar  … 左の列。アプリ名、文字つきのナビゲーション、「ポストする」（終わったら「結果を見る」）ボタン、自分のアカウント
//   RightSidebar … 右の列。検索ボックス、（部屋のレスバなら）スマホで見る・投票する QR、いま話題のトレンド、おすすめユーザー
// スマホでは出さない（app/battle/page.tsx 側で hidden md:flex などをつけて切り替える）。

"use client";

import FollowButton from "@/components/FollowButton";
import QrCode from "@/components/QrCode";
import UserIcon from "@/components/UserIcon";
import type { Trend } from "@/components/timelineFillers";
import { useState } from "react";
import { tl, useLang } from "@/lib/settings";
import { TrendMenuButton } from "@/components/TrendMenu";

export type SideNavItem = {
  key: string;
  label: string; // ホーム・見つける など
  icon: string; // SVG の線の形
  active: boolean; // いま開いている画面か（太字にする）
  badge?: number; // 青い丸の数（通知）
  onClick: () => void;
};

export function LeftSidebar({
  items,
  me,
  onMe,
  finished,
  onResult,
  resultLabel = "結果を見る",
  canPost = true,
  className = "",
}: {
  canPost?: boolean; // ポストできるか。見るだけモードでは false（青いボタンを出さない）
  resultLabel?: string; // 終わったあとのボタンの文字（投票中は「投票へ」）
  items: SideNavItem[];
  me: { name: string; handle: string; color: string }; // 自分（プレイヤー1）
  onMe: () => void; // 自分のアカウントを押したとき（プロフィールへ）
  finished: boolean; // レスバが終わったか（ボタンを「結果を見る」にする）
  onResult: () => void;
  className?: string;
}) {
  const lang = useLang();
  return (
    <aside className={`sticky top-0 h-dvh w-[88px] shrink-0 flex-col justify-between bg-black px-2 py-2 xl:w-[275px] ${className}`}>
      <div className="flex flex-col items-center xl:items-stretch">
        {/* アプリ名（ロゴのかわり） */}
        <p className="flex h-[52px] items-center justify-center px-3 text-[22px] font-black xl:justify-start">
          <svg viewBox="0 0 24 24" className="h-7 w-7" fill="currentColor" aria-label="レスバ"><path d="M12 2a10 10 0 0 0-8.7 14.9L2 22l5.3-1.4A10 10 0 1 0 12 2z" /></svg><span className="ml-2 hidden xl:inline">レスバ</span>
        </p>

        {/* 文字つきのナビゲーション */}
        {items.map((n) => (
          <button key={n.key} onClick={n.onClick} className="group flex w-fit items-center py-1">
            <span className="flex items-center gap-5 rounded-full p-3 group-hover:bg-[#181818]">
              <span className="relative">
                <svg viewBox="0 0 24 24" className="h-[26px] w-[26px]" fill="none" stroke="currentColor" strokeWidth={n.active ? 2.4 : 1.8} strokeLinecap="round" strokeLinejoin="round">
                  <path d={n.icon} />
                </svg>
                {!!n.badge && (
                  <span className="absolute -right-2 -top-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#1d9bf0] px-1 text-[11px] font-bold text-white">
                    {n.badge}
                  </span>
                )}
              </span>
              <span className={`hidden pr-4 text-[20px] xl:inline ${n.active ? "font-bold" : ""}`}>{n.label}</span>
            </span>
          </button>
        ))}

        {/* 大きな青いボタン（終わったら結果画面へ）。見るだけモードでは出さない */}
        {canPost && (
          <button
            onClick={finished ? onResult : undefined}
            className={`mt-4 flex h-[52px] w-[52px] items-center justify-center rounded-full bg-[#1d9bf0] text-[17px] font-bold text-white shadow-lg xl:w-[233px] ${
              finished ? "hover:bg-[#1a8cd8]" : "cursor-default"
            }`}
          >
            <span className="hidden xl:inline">{finished ? tl(lang, resultLabel) : tl(lang, "ポストする")}</span>
            <span className="text-2xl xl:hidden">{finished ? "🏆" : "+"}</span>
          </button>
        )}
      </div>

      {/* 自分のアカウント */}
      <button onClick={onMe} className="mb-2 flex items-center gap-3 rounded-full p-3 hover:bg-[#181818]">
        <UserIcon handle={me.handle} icon={me.name.slice(0, 1)} color={me.color} textClass="text-[17px]" />
        <span className="hidden min-w-0 flex-1 text-left leading-5 xl:block">
          <span className="block truncate text-[15px] font-bold">{me.name}</span>
          <span className="block truncate text-[15px] text-[#71767b]">{me.handle}</span>
        </span>
        <span className="hidden text-[#71767b] xl:inline">⋯</span>
      </button>
    </aside>
  );
}

export type SideUser = { name: string; handle: string; icon: string; iconUrl?: string; color?: string; onClick: () => void };

export function RightSidebar({
  trends,
  onTrend,
  onMoreTrends,
  users,
  onMoreUsers,
  watchUrl = null,
  className = "",
}: {
  watchUrl?: string | null; // 観客がスマホで見に来る入口（/watch）。あれば QR を出す（PC の待機画面から始めたレスバだけ）
  trends: Trend[]; // 上から1位、2位…（5件くらい）
  onTrend: (trend: Trend) => void; // トレンドを押したとき
  onMoreTrends: () => void; // 「さらに表示」（見つける画面へ）
  users: SideUser[]; // おすすめユーザー（3人くらい）
  onMoreUsers: () => void;
  className?: string;
}) {
  const lang = useLang();
  const [query, setQuery] = useState(""); // 検索欄の文字（打てるだけ。検索はしない）
  return (
    <aside className={`w-[350px] shrink-0 flex-col gap-4 self-start px-6 py-2 [&>*]:shrink-0 ${className}`}>
      {/* 右の列は固定せず、真ん中のタイムラインと一緒にスクロールする（self-start で、中身の高さのままにする） */}
      {/* 検索ボックス（文字は打てるが、検索はしない） */}
      <div className="flex items-center gap-3 rounded-full border border-[#2f3336] bg-black px-4 py-2.5 text-[15px] text-[#71767b]">
        <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth={2}>
          <path d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4" />
        </svg>
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={tl(lang, "検索")}
          className="min-w-0 flex-1 bg-transparent text-[#e7e9ea] outline-none placeholder:text-[#71767b]"
        />
      </div>

      {/* スマホで見る・投票する（会場の観客が、途中からでも入れるように） */}
      {watchUrl && (
        <section className="flex items-center gap-4 rounded-2xl border border-[#2f3336] p-4">
          <QrCode url={watchUrl} size={110} label="スマホで見るための QR コード" />
          <div className="min-w-0 leading-6">
            <p className="text-[17px] font-extrabold">📱 スマホで見る</p>
            <p className="text-[14px] text-[#71767b]">読み取ると、このスレがスマホにも出ます。終わったら勝者を投票で決めよう</p>
          </div>
        </section>
      )}

      {/* いま話題のトレンド */}
      <section className="overflow-hidden rounded-2xl border border-[#2f3336]">
        <p className="px-4 pb-1 pt-3 text-[20px] font-extrabold">{tl(lang, "いまどうしてる？")}</p>
        {trends.map((t, i) => (
          <div key={`${i}-${t.name}`} className="flex items-start gap-2 px-4 py-3 hover:bg-[#080808]">
            <button onClick={() => onTrend(t)} className="min-w-0 flex-1 text-left">
              <span className="block text-[13px] text-[#71767b]">{tl(lang, t.category)}</span>
              <span className="block truncate text-[15px] font-bold">{t.name}</span>
              <span className="block text-[13px] text-[#71767b]">{t.posts}</span>
            </button>
            <TrendMenuButton trend={t} />
          </div>
        ))}
        <button onClick={onMoreTrends} className="w-full px-4 py-3 text-left text-[15px] text-[#1d9bf0] hover:bg-[#080808]">
          {tl(lang, "さらに表示")}
        </button>
      </section>

      {/* おすすめユーザー */}
      <section className="overflow-hidden rounded-2xl border border-[#2f3336]">
        <p className="px-4 pb-1 pt-3 text-[20px] font-extrabold">{tl(lang, "おすすめユーザー")}</p>
        {users.map((u) => (
          <div key={u.handle} onClick={u.onClick} className="flex cursor-pointer items-center gap-3 px-4 py-3 hover:bg-[#080808]">
            <UserIcon handle={u.handle} icon={u.icon} color={u.color} />
            <span className="min-w-0 flex-1 leading-5">
              <span className="block truncate text-[15px] font-bold">{u.name}</span>
              <span className="block truncate text-[15px] text-[#71767b]">{u.handle}</span>
            </span>
            <FollowButton handle={u.handle} />
          </div>
        ))}
        <button onClick={onMoreUsers} className="w-full px-4 py-3 text-left text-[15px] text-[#1d9bf0] hover:bg-[#080808]">
          {tl(lang, "さらに表示")}
        </button>
      </section>

      <p className="px-4 pb-4 text-[13px] leading-5 text-[#71767b]">{tl(lang, "利用規約　プライバシーポリシー　Cookieのポリシー　© 2026 レスバ")}</p>
    </aside>
  );
}
