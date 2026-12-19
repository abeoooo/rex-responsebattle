// このファイルは何をするか：
// バトル画面の下のナビゲーションから開く、SNS風の画面たち（中身の部分だけ）。
//   ExplorePanel       … 見つける（検索ボックス・トレンド・おすすめユーザー）
//   TrendsPanel        … 見つけるの中のトレンド（いちばん上は #レスバ。押すとレスバのスレッドへ）
//   NotificationsPanel … 通知（レスバの返信・審判の引用・関係ない通知）
//   MessagesPanel      … メッセージ（会話の一覧）
//   DmPanel            … メッセージの会話の中身
// 見出しや下のナビゲーションは、app/battle/page.tsx 側で出している。
// データは components/timelineFillers.ts にある（すべて架空）。

import { DM_THREADS, EXTRA_NOTIFICATIONS, SUGGESTED_USERS, TRENDS } from "@/components/timelineFillers";

/** 丸いアイコン（絵文字、または名前の1文字目＋色） */
function Avatar({ icon, color, size = "h-10 w-10 text-xl" }: { icon: string; color?: string; size?: string }) {
  return <div className={`flex shrink-0 items-center justify-center rounded-full font-bold text-white ${size} ${color ?? "bg-[#333639]"}`}>{icon}</div>;
}

/** 「フォロー」ボタン（飾り） */
function FollowButton() {
  return <span className="shrink-0 rounded-full bg-[#eff3f4] px-4 py-1.5 text-[14px] font-bold text-[#0f1419]">フォロー</span>;
}

// ===== 見つける =====
export type Player = { name: string; handle: string; color: string };

export function ExplorePanel({
  players,
  battlePosts,
  onOpenBattle,
  onProfile,
}: {
  players: Player[];
  battlePosts: number;
  onOpenBattle: () => void;
  onProfile: (who: 0 | 1 | string) => void; // 人を押したときにプロフィールを開く（0・1 = レスバの2人、それ以外は @ID）
}) {
  const users = [
    ...players.map((p, i) => ({ name: p.name, handle: p.handle, icon: p.name.slice(0, 1), color: p.color, open: () => onProfile(i as 0 | 1) })),
    { name: "審判", handle: "@judge", icon: "👨‍⚖️", color: undefined, open: () => onProfile("@judge") },
    ...SUGGESTED_USERS.map((u) => ({ ...u, color: undefined, open: () => onProfile(u.handle) })),
  ];
  return (
    <>
      <div className="px-4 py-2">
        <div className="flex items-center gap-2 rounded-full bg-[#202327] px-4 py-2.5 text-[15px] text-[#71767b]">
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2}>
            <path d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4" />
          </svg>
          検索
        </div>
      </div>
      <TrendsPanel battlePosts={battlePosts} onOpenBattle={onOpenBattle} />
      <p className="border-t border-[#2f3336] px-4 pb-1 pt-3 text-[20px] font-extrabold">おすすめユーザー</p>
      {users.map((u) => (
        <div key={u.handle} onClick={u.open} className="flex cursor-pointer items-center gap-3 px-4 py-3 active:bg-[#080808]">
          <Avatar icon={u.icon} color={u.color} />
          <div className="min-w-0 flex-1 leading-5">
            <p className="truncate text-[15px] font-bold">{u.name}</p>
            <p className="truncate text-[15px] text-[#71767b]">{u.handle}</p>
          </div>
          <FollowButton />
        </div>
      ))}
    </>
  );
}

// ===== トレンド =====
export function TrendsPanel({ battlePosts, onOpenBattle }: { battlePosts: number; onOpenBattle: () => void }) {
  const trends = [{ category: "いま話題・トレンド", name: "#レスバ", posts: `${(battlePosts * 1234 + 8000).toLocaleString()}件のポスト` }, ...TRENDS];
  return (
    <>
      <p className="px-4 pb-1 pt-3 text-[20px] font-extrabold">あなた向けのトレンド</p>
      {trends.map((t, i) => (
        <button
          key={t.name}
          onClick={i === 0 ? onOpenBattle : undefined}
          className="flex w-full items-start justify-between px-4 py-3 text-left active:bg-[#080808]"
        >
          <span className="min-w-0 leading-5">
            <span className="block text-[13px] text-[#71767b]">
              {i + 1} · {t.category}
            </span>
            <span className="block truncate text-[15px] font-bold">{t.name}</span>
            <span className="block text-[13px] text-[#71767b]">{t.posts}</span>
          </span>
          <span className="text-[#71767b]">⋯</span>
        </button>
      ))}
    </>
  );
}

// ===== 通知 =====
export type BattleNotification = { icon: string; color?: string; text: string; quote?: string; onClick: () => void };

export function NotificationsPanel({ items }: { items: BattleNotification[] }) {
  return (
    <>
      {items.map((n, i) => (
        <button key={i} onClick={n.onClick} className="flex w-full gap-3 border-b border-[#2f3336] px-4 py-3 text-left active:bg-[#080808]">
          <Avatar icon={n.icon} color={n.color} size="h-8 w-8 text-base" />
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] leading-5">{n.text}</span>
            {n.quote && <span className="mt-1 block text-[15px] leading-5 text-[#71767b]">{n.quote}</span>}
          </span>
        </button>
      ))}
      {EXTRA_NOTIFICATIONS.map((n) => (
        <div key={n.text} className="flex gap-3 border-b border-[#2f3336] px-4 py-3">
          <Avatar icon={n.icon} size="h-8 w-8 text-base" />
          <p className="text-[15px] leading-5">{n.text}</p>
        </div>
      ))}
    </>
  );
}

// ===== メッセージ（会話の一覧） =====
export function MessagesPanel({ onOpen }: { onOpen: (index: number) => void }) {
  return (
    <>
      {DM_THREADS.map((d, i) => (
        <button key={d.handle} onClick={() => onOpen(i)} className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-[#080808]">
          <Avatar icon={d.icon} size="h-12 w-12 text-2xl" />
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
        <Avatar icon={d.icon} size="h-16 w-16 text-3xl" />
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
