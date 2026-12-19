// このファイルは何をするか：
// タイムラインに混ぜる「レスバと関係ない投稿」と「広告（プロモーション）」の見た目の部品。
// データは components/timelineFillers.ts にある。
// SimplePost は、観客や審判の返信など「アイコンが絵文字のふつうの投稿」に使う。
// onProfile を渡すとアイコン・名前からプロフィールを開け、postId を渡すといいね・リポストを自分で押せる。

"use client";

import type { MouseEvent, ReactNode } from "react";

import PostActions from "@/components/PostActions";
import type { AdPost, FillerPost as FillerPostData } from "@/components/timelineFillers";

/** アイコン・名前を押したとき、投稿全体の動きは止めてプロフィールを開く */
const profileClick = (onProfile?: () => void) =>
  onProfile
    ? (e: MouseEvent) => {
        e.stopPropagation();
        onProfile();
      }
    : undefined;

/** 絵文字の丸いアイコン（押せる） */
function EmojiIcon({ icon, onProfile, color = "bg-[#333639] text-xl" }: { icon: ReactNode; onProfile?: () => void; color?: string }) {
  return (
    <div
      onClick={profileClick(onProfile)}
      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${color} ${onProfile ? "cursor-pointer" : ""}`}
    >
      {icon}
    </div>
  );
}

/** ふつうの投稿 */
export function FillerPost({
  post,
  time,
  onProfile,
  postId,
  iconColor,
}: {
  post: FillerPostData;
  time: string;
  onProfile?: () => void;
  postId?: string;
  iconColor?: string; // アイコンの背景色など（レスバの2人の赤・青に使う。省略すると灰色）
}) {
  return (
    <article className="flex gap-3 border-b border-[#2f3336] px-4 py-3">
      <EmojiIcon icon={post.icon} onProfile={onProfile} color={iconColor} />
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1 truncate text-[15px]">
          <span onClick={profileClick(onProfile)} className="cursor-pointer truncate font-bold text-[#e7e9ea] hover:underline">
            {post.name}
          </span>
          <span className="truncate text-[#71767b]">
            {post.handle} · {time}
          </span>
          <span className="ml-auto shrink-0 text-[#71767b]">⋯</span>
        </p>
        <p className="mt-0.5 text-[15px] leading-snug text-[#e7e9ea]">{post.text}</p>
        <PostActions replies={Math.round(post.likes / 40)} reposts={Math.round(post.likes / 9)} likes={post.likes} views={post.likes * 23} postId={postId} />
      </div>
    </article>
  );
}

/** 広告（プロモーション） */
export function AdPostView({ ad, onProfile }: { ad: AdPost; onProfile?: () => void }) {
  return (
    <article className="flex gap-3 border-b border-[#2f3336] px-4 py-3">
      <EmojiIcon icon={ad.icon} onProfile={onProfile} />
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1 truncate text-[15px]">
          <span onClick={profileClick(onProfile)} className="cursor-pointer truncate font-bold text-[#e7e9ea] hover:underline">
            {ad.name}
          </span>
          <span className="truncate text-[#71767b]">{ad.handle}</span>
          <span className="ml-auto shrink-0 text-[#71767b]">⋯</span>
        </p>
        <p className="mt-0.5 text-[15px] leading-snug text-[#e7e9ea]">{ad.text}</p>

        {/* 広告カード */}
        <div className="mt-2 overflow-hidden rounded-2xl border border-[#2f3336]">
          <div className="flex h-28 items-center justify-center bg-gradient-to-br from-[#16181c] to-[#202327] text-5xl">{ad.cardEmoji}</div>
          <div className="flex items-center justify-between gap-2 px-3 py-2">
            <p className="truncate text-[14px] font-bold">{ad.cardTitle}</p>
            <span className="shrink-0 rounded-full bg-[#eff3f4] px-4 py-1.5 text-[14px] font-bold text-[#0f1419]">{ad.button}</span>
          </div>
        </div>

        <p className="mt-2 flex items-center gap-1 text-[12px] text-[#71767b]">
          <span aria-hidden>↗</span> プロモーション
        </p>
      </div>
    </article>
  );
}

/** 絵文字アイコンのふつうの投稿（観客や審判の返信に使う） */
export function SimplePost({
  name,
  handle,
  icon,
  text,
  time,
  replyTo,
  likes,
  verified = false,
  onProfile,
  postId,
}: {
  name: string;
  handle: string;
  icon: string;
  text: string;
  time: string;
  replyTo?: string;
  likes: number;
  verified?: boolean;
  onProfile?: () => void; // アイコン・名前を押したとき（プロフィールを開く）
  postId?: string; // 投稿のID（渡すと、いいね・リポストを自分で押せる）
}) {
  return (
    <article className="flex gap-3 border-b border-[#2f3336] px-4 py-3">
      <EmojiIcon icon={icon} onProfile={onProfile} />
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1 truncate text-[15px] leading-5">
          <span onClick={profileClick(onProfile)} className="cursor-pointer truncate font-bold text-[#e7e9ea] hover:underline">
            {name}
          </span>
          {verified && (
            <svg viewBox="0 0 24 24" className="h-[18px] w-[18px] shrink-0" aria-label="公式">
              <circle cx="12" cy="12" r="10" fill="#1d9bf0" />
              <path d="M7.5 12.5l3 3 6-6.5" fill="none" stroke="white" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          )}
          <span className="truncate text-[#71767b]">
            {handle} · {time}
          </span>
          <span className="ml-auto shrink-0 text-[#71767b]">⋯</span>
        </p>
        {replyTo && (
          <p className="text-[15px] leading-5 text-[#71767b]">
            返信先: <span className="text-[#1d9bf0]">{replyTo}</span>さん
          </p>
        )}
        <p className="mt-0.5 text-[15px] leading-5 text-[#e7e9ea]">{text}</p>
        <PostActions replies={0} reposts={Math.round(likes / 9)} likes={likes} views={likes * 23 + 15} postId={postId} />
      </div>
    </article>
  );
}
