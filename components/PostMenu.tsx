// このファイルは何をするか：
// 投稿の「⋯（三点リーダー）」を押したときに出すメニュー（通報・ブックマーク・引用を見る）の部品。
// 投稿の部品（ReplyPost・FillerPost・SimplePost・FocusPost）は PostMenuButton を置き、
// app/battle/page.tsx が PostMenuContext.Provider で「開く」働きを渡す。
// 通報とブックマークは、この画面の中だけで覚える（サーバーには送らない）。
// また、投稿の返信・引用は、投稿のIDから決まる見本の投稿（観客の投稿）を使う。

"use client";

import { createContext, useContext, type MouseEvent } from "react";
import { SPECTATOR_REPLIES, type SpectatorReply } from "@/components/timelineFillers";

/** 押された投稿の中身（メニュー・詳細・引用で使う） */
export type PostMeta = {
  postId: string; // 投稿のID（いいねなどと同じ）
  name: string; // 名前
  handle: string; // @ID
  icon: string; // アイコンの文字・絵文字
  text: string; // 本文
  time: string; // 投稿時刻（表示用）
};

export const PostMenuContext = createContext<((meta: PostMeta) => void) | null>(null);

/** 投稿のIDから、いつも同じ番号を作る（同じ投稿なら、いつも同じ返信・引用になる） */
const hashOf = (s: string) => {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
};

/** 投稿への返信（観客の投稿から3つ） */
export const repliesOf = (postId: string): SpectatorReply[] => {
  const h = hashOf(postId);
  return [0, 1, 2].map((k) => SPECTATOR_REPLIES[(h + k * 5) % SPECTATOR_REPLIES.length]);
};

/** 投稿を引用したポスト（観客の投稿から3つ。返信とは別の順番） */
export const quotesOf = (postId: string): SpectatorReply[] => {
  const h = hashOf(`quote:${postId}`);
  return [0, 1, 2].map((k) => SPECTATOR_REPLIES[(h + k * 7 + 3) % SPECTATOR_REPLIES.length]);
};

/** 三点リーダーのボタン。押すとメニューを開く（Provider の外では、ただの飾り） */
export function PostMenuButton({ meta }: { meta?: PostMeta }) {
  const open = useContext(PostMenuContext);
  if (!meta || !open) return <span className="ml-auto shrink-0 text-[#71767b]">⋯</span>;
  return (
    <button
      type="button"
      aria-label="その他の操作"
      onClick={(e: MouseEvent) => {
        e.stopPropagation();
        open(meta);
      }}
      className="ml-auto shrink-0 px-1 text-[#71767b] active:opacity-60"
    >
      ⋯
    </button>
  );
}

/** メニュー（画面の下から出る）。ブックマーク・通報・引用を見る */
export function PostMenuSheet({
  bookmarked,
  reported,
  onBookmark,
  onReport,
  onQuotes,
  onClose,
}: {
  bookmarked: boolean;
  reported: boolean;
  onBookmark: () => void;
  onReport: () => void;
  onQuotes: () => void;
  onClose: () => void;
}) {
  const item = "flex w-full items-center gap-3 px-5 py-4 text-left text-[16px] text-[#e7e9ea] active:bg-[#181818]";
  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end bg-black/50" onClick={onClose}>
      <div className="mx-auto w-full max-w-[600px] rounded-t-2xl bg-[#16181c] pb-6 pt-2" onClick={(e) => e.stopPropagation()}>
        <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-[#536471]" />
        <button type="button" onClick={onBookmark} className={item}>
          <span>{bookmarked ? "🔖" : "📑"}</span>
          {bookmarked ? "ブックマークから削除" : "このポストをブックマーク"}
        </button>
        <button type="button" onClick={onQuotes} className={item}>
          <span>💬</span>引用を見る
        </button>
        <button type="button" onClick={onReport} disabled={reported} className={`${item} disabled:opacity-60`}>
          <span>🚩</span>{reported ? "通報しました（ありがとうございます）" : "ポストを通報"}
        </button>
        <button type="button" onClick={onClose} className="mt-1 w-full px-5 py-4 text-center text-[16px] font-bold text-[#e7e9ea] active:bg-[#181818]">
          閉じる
        </button>
      </div>
    </div>
  );
}
