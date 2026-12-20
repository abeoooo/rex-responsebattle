// このファイルは何をするか：
// バトル画面の下のナビゲーションから開く、SNS風の画面たち（中身の部分だけ）。
//   ExplorePanel       … 見つける（検索ボックス、あなた向け／トレンド／ニュース／スポーツのタブ、おすすめユーザー）
//   TrendsPanel        … 見つけるの中の順位つきの一覧（押すとそのワードの検索結果へ）
//   NotificationsPanel … 通知（すべて／認証済み／メンションのタブ。いいね・リポスト・フォロー・返信・引用）
//   MessagesPanel      … メッセージ（会話の一覧）
//   DmPanel            … メッセージの会話の中身
// 見出しや下のナビゲーションは、app/battle/page.tsx 側で出している。
// データは components/timelineFillers.ts にある（すべて架空）。

"use client";

import FollowButton from "@/components/FollowButton";
import UserIcon from "@/components/UserIcon";
import type { PlayerIndex } from "@/types";
import { useState, type ReactNode } from "react";
import { postCountLabel, tl, useLang } from "@/lib/settings";
import { TrendMenuButton } from "@/components/TrendMenu";
import {
  DM_THREADS,
  FOR_YOU_TRENDS,
  HACKZ,
  NEWS_TRENDS,
  SPORTS_TRENDS,
  SUGGESTED_USERS,
  TRENDING_TRENDS,
  type Trend,
} from "@/components/timelineFillers";

/** 丸いアイコン（@ID のアイコン画像があれば画像、なければ絵文字や名前の1文字目。大きさは px） */
function HandleIcon({ handle, icon, color, px, textClass }: { handle: string; icon: string; color?: string; px: number; textClass: string }) {
  return <UserIcon handle={handle} icon={icon} color={color} size={px} textClass={textClass} />;
}


// ===== 見つける =====
export type Player = { name: string; handle: string; color: string };

// 見つける欄の上のタブ。あなた向けは15位まで、ほかは30位まで出す
type ExploreTab = "foryou" | "trending" | "news" | "sports";
const EXPLORE_TABS: { key: ExploreTab; label: string; title: string }[] = [
  { key: "foryou", label: "あなた向け", title: "あなた向けのトレンド" },
  { key: "trending", label: "トレンド", title: "トレンド" },
  { key: "news", label: "ニュース", title: "ニュース" },
  { key: "sports", label: "スポーツ", title: "スポーツ" },
];

export function ExplorePanel({
  players,
  battlePosts,
  onTrend,
  onProfile,
  pullIndicator,
}: {
  players: Player[];
  battlePosts: number;
  pullIndicator?: ReactNode; // プルトゥリフレッシュの回るマーク（検索・タブの下に出す）
  onTrend: (trend: Trend) => void; // トレンドを押したとき（そのワードの検索結果へ）
  onProfile: (who: PlayerIndex | string) => void; // 人を押したときにプロフィールを開く（番号 = レスバに出た人、それ以外は @ID）
}) {
  const lang = useLang();
  const [tab, setTab] = useState<ExploreTab>("foryou");
  const users = [
    ...players.map((p, i) => ({ name: p.name, handle: p.handle, icon: p.name.slice(0, 1), color: p.color, open: () => onProfile(i as PlayerIndex) })),
    { name: "審判", handle: "@judge", icon: "👨‍⚖️", color: undefined, open: () => onProfile("@judge") },
    { ...HACKZ, color: undefined, open: () => onProfile(HACKZ.handle) },
    ...SUGGESTED_USERS.map((u) => ({ ...u, color: undefined, open: () => onProfile(u.handle) })),
  ];
  // #レスバ（件数はレスが増えるたびに増える）。あなた向けとトレンドの1位に出す
  const battleTrend: Trend = { category: "いま話題・トレンド", name: "#レスバ", posts: postCountLabel(lang, battlePosts * 1234 + 8000) };
  const lists: Record<ExploreTab, Trend[]> = {
    foryou: [battleTrend, ...FOR_YOU_TRENDS].slice(0, 15),
    trending: [battleTrend, ...TRENDING_TRENDS].slice(0, 30),
    news: NEWS_TRENDS.slice(0, 30),
    sports: SPORTS_TRENDS.slice(0, 30),
  };
  const current = EXPLORE_TABS.find((t) => t.key === tab) ?? EXPLORE_TABS[0];
  const [query, setQuery] = useState(""); // 検索欄の文字（打てるだけ。検索はしない）

  return (
    <>
      {/* 検索とタブは上に固定する（引っ張っても動かない）。その下の一覧だけが、引っ張りで動く */}
      <div className="sticky top-[53px] z-10 bg-black/65 backdrop-blur-md">
      <div className="px-4 py-2">
        <div className="flex items-center gap-2 rounded-full bg-[#202327] px-4 py-2.5 text-[15px] text-[#71767b]">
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
      </div>

      {/* タブ（あなた向け／トレンド／ニュース／スポーツ） */}
      <nav className="grid grid-cols-4 border-b border-[#2f3336] text-[15px]">
        {EXPLORE_TABS.map((t) => (
          <button key={t.key} onClick={() => setTab(t.key)} className="flex justify-center py-4 active:bg-[#181818]">
            <span className={`relative whitespace-nowrap ${tab === t.key ? "font-bold text-[#e7e9ea]" : "text-[#71767b]"}`}>
              {tl(lang, t.label)}
              {tab === t.key && <span className="absolute -bottom-4 left-0 h-1 w-full rounded-full bg-[#1d9bf0]" />}
            </span>
          </button>
        ))}
      </nav>
      </div>
      {pullIndicator}

      <TrendsPanel title={tl(lang, current.title)} trends={lists[tab]} onTrend={onTrend} wrap={tab === "news"} />

      {/* おすすめユーザーは「あなた向け」のときだけ */}
      {tab === "foryou" && (
        <>
          <p className="border-t border-[#2f3336] px-4 pb-1 pt-3 text-[20px] font-extrabold">{tl(lang, "おすすめユーザー")}</p>
          {users.map((u) => (
            <div key={u.handle} onClick={u.open} className="flex cursor-pointer items-center gap-3 px-4 py-3 active:bg-[#080808]">
              <HandleIcon handle={u.handle} icon={u.icon} color={u.color} px={40} textClass="text-xl" />
              <div className="min-w-0 flex-1 leading-5">
                <p className="truncate text-[15px] font-bold">{u.name}</p>
                <p className="truncate text-[15px] text-[#71767b]">{u.handle}</p>
              </div>
              <FollowButton handle={u.handle} />
            </div>
          ))}
        </>
      )}
    </>
  );
}

// ===== トレンドの一覧（順位つき。押すとそのワードの検索結果へ） =====
export function TrendsPanel({
  title,
  trends,
  onTrend,
  wrap = false,
}: {
  title: string; // 一覧の見出し
  trends: Trend[]; // 上から1位、2位…
  onTrend: (trend: Trend) => void;
  wrap?: boolean; // 長い見出し（ニュース）を折り返して全部見せるか
}) {
  return (
    <>
      <p className="px-4 pb-1 pt-3 text-[20px] font-extrabold">{title}</p>
      {trends.map((t, i) => (
        <div key={`${i}-${t.name}`} className="flex items-start gap-2 px-4 py-3 active:bg-[#080808]">
          <button onClick={() => onTrend(t)} className="min-w-0 flex-1 text-left">
            <span className="block leading-5">
              <span className="block text-[13px] text-[#71767b]">
                {i + 1} · {t.category}
              </span>
              <span className={`block text-[15px] font-bold ${wrap ? "" : "truncate"}`}>{t.name}</span>
              <span className="block text-[13px] text-[#71767b]">{t.posts}</span>
            </span>
          </button>
          <TrendMenuButton trend={t} />
        </div>
      ))}
    </>
  );
}

// ===== 通知 =====
// 通知の種類：
//   like / repost / follow … 左に大きなアイコン（ハート・リポスト・人）、右に押した人のアイコンの列と文
//   post                  … 返信・引用など。投稿そのもの（page.tsx で作った部品）をそのまま出す
export type NotificationActor = { name: string; handle?: string; icon: string; color?: string; onClick?: () => void };
export type BattleNotification =
  | {
      kind: "like" | "repost" | "follow";
      actors: NotificationActor[]; // 押した人（アイコンは最大8人まで並べる）
      others: number; // actors 以外に押した人の数（「他〇人」）
      quote?: string; // いいね・リポストされた自分のポストの本文
      verified?: boolean; // 認証済みの人からの通知か（「認証済み」タブに出す）
      onClick?: () => void;
    }
  | { kind: "post"; node: ReactNode; verified?: boolean; mention?: boolean }; // mention = 自分あての返信（「メンション」タブに出す）

type NotifTab = "all" | "verified" | "mentions";
const NOTIF_TABS: { key: NotifTab; label: string }[] = [
  { key: "all", label: "すべて" },
  { key: "verified", label: "認証済み" },
  { key: "mentions", label: "メンション" },
];

// 左に出す大きなアイコン（いいね = ピンクのハート、リポスト = 緑の矢印、フォロー = 青い人）
const NOTIF_ICONS = {
  like: { d: "M12 21s-8-5-8-11.5A4.5 4.5 0 0 1 12 6a4.5 4.5 0 0 1 8 3.5C20 16 12 21 12 21z", color: "text-[#f91880]", fill: true },
  repost: { d: "M7 7h10l-3-3M17 17H7l3 3M17 7v6M7 17v-6", color: "text-[#00ba7c]", fill: false },
  follow: { d: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0z", color: "text-[#1d9bf0]", fill: true },
};
const NOTIF_TEXT = {
  like: "あなたのポストをいいねしました",
  repost: "あなたのポストをリポストしました",
  follow: "にフォローされました",
};

export function NotificationsPanel({ items }: { items: BattleNotification[] }) {
  const [tab, setTab] = useState<NotifTab>("all");
  const shownItems = items.filter((n) => (tab === "all" ? true : tab === "verified" ? n.verified : n.kind === "post" && n.mention));

  return (
    <>
      {/* タブ（すべて／認証済み／メンション） */}
      <nav className="grid grid-cols-3 border-b border-[#2f3336] text-[15px]">
        {NOTIF_TABS.map((t) => (
          <button key={t.key} onClick={() => setTab(t.key)} className="flex justify-center py-4 active:bg-[#181818]">
            <span className={`relative ${tab === t.key ? "font-bold text-[#e7e9ea]" : "text-[#71767b]"}`}>
              {t.label}
              {tab === t.key && <span className="absolute -bottom-4 left-0 h-1 w-full rounded-full bg-[#1d9bf0]" />}
            </span>
          </button>
        ))}
      </nav>

      {shownItems.length === 0 && (
        <div className="px-8 py-10">
          <p className="text-[31px] font-extrabold leading-9">{tab === "verified" ? "認証済みの通知はまだありません" : "メンションはまだありません"}</p>
          <p className="mt-2 text-[15px] text-[#71767b]">だれかから反応があると、ここに表示されます。</p>
        </div>
      )}

      {shownItems.map((n, i) => {
        if (n.kind === "post") return <div key={i}>{n.node}</div>;
        const icon = NOTIF_ICONS[n.kind];
        const first = n.actors[0];
        return (
          <div key={i} onClick={n.onClick} className={`flex gap-3 border-b border-[#2f3336] px-4 py-3 ${n.onClick ? "cursor-pointer active:bg-[#080808]" : ""}`}>
            {/* 左：大きなアイコン */}
            <div className="flex w-10 shrink-0 justify-end">
              <svg viewBox="0 0 24 24" className={`h-8 w-8 ${icon.color}`} fill={icon.fill ? "currentColor" : "none"} stroke="currentColor" strokeWidth={icon.fill ? 0 : 2.2} strokeLinecap="round" strokeLinejoin="round">
                <path d={icon.d} />
              </svg>
            </div>
            {/* 右：押した人のアイコンの列、文、自分のポスト */}
            <div className="min-w-0 flex-1">
              <div className="flex gap-1.5">
                {n.actors.slice(0, 8).map((a, k) => (
                  <UserIcon
                    key={k}
                    handle={a.handle}
                    icon={a.icon}
                    color={a.color}
                    size={32}
                    textClass="text-base"
                    onClick={(e) => {
                      if (!a.onClick) return;
                      e.stopPropagation();
                      a.onClick();
                    }}
                  />
                ))}
              </div>
              <p className="mt-2 text-[15px] leading-5">
                <span className="font-bold">{first?.name}</span>さん
                {n.others > 0 && <span>、他{n.others.toLocaleString()}人</span>}
                {n.kind === "follow" ? NOTIF_TEXT.follow : `が${NOTIF_TEXT[n.kind]}`}
              </p>
              {n.quote && <p className="mt-2 line-clamp-3 text-[15px] leading-5 text-[#71767b]">{n.quote}</p>}
            </div>
          </div>
        );
      })}
    </>
  );
}

// ===== メッセージ（会話の一覧） =====
export function MessagesPanel({ onOpen }: { onOpen: (index: number) => void }) {
  return (
    <>
      {DM_THREADS.map((d, i) => (
        <button key={d.handle} onClick={() => onOpen(i)} className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-[#080808]">
          <HandleIcon handle={d.handle} icon={d.icon} px={48} textClass="text-2xl" />
          <span className="min-w-0 flex-1 leading-5">
            <span className="flex gap-1 text-[15px]">
              <span className="truncate font-bold">{d.name}</span>
              <span className="truncate text-[#71767b]">{d.handle}</span>
            </span>
            <span className="block truncate text-[15px] text-[#71767b]">{d.messages.at(-1)?.text}</span>
          </span>
        </button>
      ))}
    </>
  );
}

// ===== メッセージの会話の中身 =====
export function DmPanel({ index }: { index: number }) {
  const d = DM_THREADS[index];
  if (!d) return null;
  return (
    <>
      <div className="flex flex-col items-center gap-1 border-b border-[#2f3336] px-4 py-6">
        <HandleIcon handle={d.handle} icon={d.icon} px={64} textClass="text-3xl" />
        <p className="mt-1 text-[15px] font-bold">{d.name}</p>
        <p className="text-[15px] text-[#71767b]">{d.handle}</p>
      </div>
      <div className="flex flex-col gap-2 px-4 py-4">
        {d.messages.map((m, i) => (
          <p
            key={i}
            className={`max-w-[80%] rounded-3xl px-4 py-2.5 text-[15px] leading-5 ${
              m.me ? "self-end rounded-br-md bg-[#1d9bf0] text-white" : "self-start rounded-bl-md bg-[#2f3336] text-[#e7e9ea]"
            }`}
          >
            {m.text}
          </p>
        ))}
      </div>
      {/* 入力欄（飾り） */}
      <div className="mx-4 mt-2 rounded-full bg-[#202327] px-4 py-2.5 text-[15px] text-[#71767b]">新しいメッセージを作成</div>
    </>
  );
}
