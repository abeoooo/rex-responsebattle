// このファイルは何をするか：
// SNSの投稿の下に並ぶ「返信・リポスト・いいね・表示回数」のアイコンと数字の部品。
// アイコンは画像ファイルを使わず、SVG（線で描く図形）で書いている。
// 数字は RollingNumber で出すので、増えたときにドラムロールのように転がる。
// postId を渡すと、リポスト・いいねを自分で押して付け外しできる（押すと数が1増え、色が付く）。

"use client";

import type { MouseEvent } from "react";
import { useInteractions } from "@/components/PostInteractions";
import RollingNumber from "@/components/RollingNumber";

type Props = {
  replies: number; // 返信の数
  reposts: number; // リポストの数（バトル画面ではダメージ）
  likes: number; // いいねの数（自分のいいねは含めない。押したらここに1足して出す）
  views: number; // 表示回数
  postId?: string; // 投稿のID。渡すと、いいね・リポストを押せるようになる
};

/** 共通の線の太さ・大きさで SVG アイコンを描く */
function Icon({ d, filled = false }: { d: string; filled?: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-[18px] w-[18px]"
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={d} />
    </svg>
  );
}

const ICONS = {
  reply: "M4 12a8 8 0 0 1 8-8h1a7 7 0 0 1 0 14h-2l-5 3v-4.5A8 8 0 0 1 4 12z",
  repost: "M7 7h10l-3-3M17 17H7l3 3M17 7v6M7 17v-6",
  like: "M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z",
  views: "M5 20V11M10 20V5M15 20v-7M20 20V9",
};

/** 1000 以上は「1.2万」のように短くする */
function short(n: number) {
  return n >= 10000 ? `${(n / 10000).toFixed(1)}万` : String(n);
}

export default function PostActions({ replies, reposts, likes, views, postId }: Props) {
  const ctx = useInteractions();
  const liked = !!(ctx && postId && ctx.liked(postId));
  const reposted = !!(ctx && postId && ctx.reposted(postId));

  // ボタンを押しても、投稿そのもの（詳細へ進む）は押されないようにする
  const press = (fn?: (id: string) => void) => (e: MouseEvent) => {
    e.stopPropagation();
    if (fn && postId) fn(postId);
  };

  return (
    <div className="mt-2 flex justify-between pr-6 text-[13px] text-[#71767b]">
      <span className="flex items-center gap-1">
        <Icon d={ICONS.reply} />
        {replies > 0 && short(replies)}
      </span>
      <button onClick={press(ctx?.toggleRepost)} className={`flex items-center gap-1 active:scale-90 ${reposted ? "text-[#00ba7c]" : ""}`} aria-label="リポスト">
        <Icon d={ICONS.repost} />
        <RollingNumber value={reposts + (reposted ? 1 : 0)} format={short} />
      </button>
      <button onClick={press(ctx?.toggleLike)} className={`flex items-center gap-1 active:scale-90 ${liked ? "text-[#f91880]" : ""}`} aria-label="いいね">
        <Icon d={ICONS.like} filled={liked} />
        <RollingNumber value={likes + (liked ? 1 : 0)} format={short} />
      </button>
      <span className="flex items-center gap-1">
        <Icon d={ICONS.views} />
        <RollingNumber value={views} format={short} />
      </span>
    </div>
  );
}
