// このファイルは何をするか：
// タイムラインに混ぜる「レスバと関係ない投稿」と「広告（プロモーション）」の見た目の部品。
// データは components/timelineFillers.ts にある。
// SimplePost は、観客や審判の返信など「アイコンが絵文字のふつうの投稿」に使う。
// onProfile を渡すとアイコン・名前からプロフィールを開け、postId を渡すといいね・リポストを自分で押せる。
// 投稿のデータに iconUrl があればアイコンを画像に、video があれば動画のカードを出す。
// iconImage に Discord のアイコンの URL を渡すと、それをアイコンに出す（ほかの人の今までのレスバ用）。
// extra を渡すと、本文の下にカードなどを出す（掲示板のまとめ投稿のリンクカード用）。

"use client";

import type { MouseEvent, ReactNode } from "react";

import PostActions from "@/components/PostActions";
import UserIcon from "@/components/UserIcon";
import { PostMenuButton, fillerCounts, simpleCounts } from "@/components/PostMenu";
import type { AdPost, FillerPost as FillerPostData } from "@/components/timelineFillers";

/** アイコン・名前を押したとき、投稿全体の動きは止めてプロフィールを開く */
const profileClick = (onProfile?: () => void) =>
  onProfile
    ? (e: MouseEvent) => {
        e.stopPropagation();
        onProfile();
      }
    : undefined;

/** 丸いアイコン（押せる）。@ID のアイコン画像があれば画像、なければ絵文字 */
function EmojiIcon({
  icon,
  handle,
  onProfile,
  color = "bg-[#333639]",
  image,
}: {
  icon: string;
  handle?: string;
  onProfile?: () => void;
  color?: string;
  image?: string;
}) {
  return (
    <UserIcon handle={handle} icon={icon} color={color} textClass={color.includes("text-") ? "" : "text-xl"} imageUrl={image} onClick={profileClick(onProfile)} />
  );
}

/** ふつうの投稿 */
export function FillerPost({
  post,
  time,
  onProfile,
  postId,
  iconColor,
  iconImage,
  onOpen,
  extra,
}: {
  post: FillerPostData;
  time: string;
  onProfile?: () => void;
  postId?: string;
  iconColor?: string; // アイコンの背景色など（レスバの2人の赤・青に使う。省略すると灰色）
  iconImage?: string; // Discord のアイコンの URL
  onOpen?: () => void; // 押したとき（投稿の詳細を開く）
  extra?: ReactNode; // 本文の下に出すもの（リンクカードなど）
}) {
  return (
    <article onClick={onOpen} className={`flex gap-3 border-b border-[#2f3336] px-4 py-3 ${onOpen ? "cursor-pointer active:bg-[#080808]" : ""}`}>
      <EmojiIcon icon={post.icon} handle={post.handle} onProfile={onProfile} color={iconColor} image={iconImage} />
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1 truncate text-[15px]">
          <span onClick={profileClick(onProfile)} className="cursor-pointer truncate font-bold text-[#e7e9ea] hover:underline">
            {post.name}
          </span>
          <span className="truncate text-[#71767b]">
            {post.handle} · {time}
          </span>
          <PostMenuButton meta={postId ? { postId, name: post.name, handle: post.handle, icon: post.icon, text: post.text, time, counts: fillerCounts(post.likes, postId) } : undefined} />
        </p>
        <p className="mt-0.5 whitespace-pre-wrap text-[15px] leading-snug text-[#e7e9ea]">{post.text}</p>
        {post.video && <VideoCard {...post.video} />}
        {extra}
        <PostActions {...fillerCounts(post.likes, postId ?? "")} postId={postId} />
      </div>
    </article>
  );
}

/** 動画のカード（押すと、動画のチャンネルを新しいタブで開く） */
function VideoCard({ title, url, short = false }: { title: string; url: string; short?: boolean }) {
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => e.stopPropagation()}
      className="mt-2 block overflow-hidden rounded-2xl border border-[#2f3336] active:opacity-80"
    >
      <div className="relative flex aspect-video items-center justify-center bg-gradient-to-br from-[#f5b800] to-[#7a5c00]">
        <span className="flex h-14 w-14 items-center justify-center rounded-full bg-black/60 pl-1 text-2xl text-white">▶</span>
        {short && <span className="absolute left-2 top-2 rounded bg-black/70 px-1.5 py-0.5 text-[11px] font-bold text-white">ショート</span>}
      </div>
      <div className="px-3 py-2">
        <p className="text-[13px] text-[#71767b]">youtube.com</p>
        <p className="truncate text-[15px] text-[#e7e9ea]">{title}</p>
      </div>
    </a>
  );
}

/** 広告カードの中身。image があれば画像、なければ絵文字を出す。url があるときだけ、押すとリンク先を新しいタブで開く */
function AdCard({ ad }: { ad: AdPost }) {
  const body = (
    <>
      {ad.image ? (
        // 画像がある広告（掲示板と同じスポンサーの画像）。白い背景の上に、画像全体が見えるように出す
        // eslint-disable-next-line @next/next/no-img-element
        <img src={ad.image} alt={ad.name} className="h-40 w-full bg-white object-contain p-3" />
      ) : (
        <div className="flex h-28 items-center justify-center bg-gradient-to-br from-[#16181c] to-[#202327] text-5xl">{ad.cardEmoji}</div>
      )}
      <div className="flex items-center justify-between gap-2 px-3 py-2">
        <p className="truncate text-[14px] font-bold">{ad.cardTitle}</p>
        <span className="shrink-0 rounded-full bg-[#eff3f4] px-4 py-1.5 text-[14px] font-bold text-[#0f1419]">{ad.button}</span>
      </div>
    </>
  );
  const className = "mt-2 block overflow-hidden rounded-2xl border border-[#2f3336] active:opacity-80";
  return ad.url ? (
    <a href={ad.url} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className={className}>
      {body}
    </a>
  ) : (
    <div className={className}>{body}</div>
  );
}

/** 広告（プロモーション） */
export function AdPostView({ ad, onProfile }: { ad: AdPost; onProfile?: () => void }) {
  return (
    <article className="flex gap-3 border-b border-[#2f3336] px-4 py-3">
      <EmojiIcon icon={ad.icon} handle={ad.handle} onProfile={onProfile} />
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1 truncate text-[15px]">
          <span onClick={profileClick(onProfile)} className="cursor-pointer truncate font-bold text-[#e7e9ea] hover:underline">
            {ad.name}
          </span>
          <span className="truncate text-[#71767b]">{ad.handle}</span>
          <span className="ml-auto shrink-0 text-[#71767b]">⋯</span>
        </p>
        <p className="mt-0.5 text-[15px] leading-snug text-[#e7e9ea]">{ad.text}</p>

        {/* 広告カード（url があれば、押すとリンク先を新しいタブで開く） */}
        <AdCard ad={ad} />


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
  iconImage,
  onOpen,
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
  iconImage?: string; // Discord のアイコンの URL
  onOpen?: () => void; // 押したとき（投稿の詳細を開く）
}) {
  return (
    <article onClick={onOpen} className={`flex gap-3 border-b border-[#2f3336] px-4 py-3 ${onOpen ? "cursor-pointer active:bg-[#080808]" : ""}`}>
      <EmojiIcon icon={icon} handle={handle} onProfile={onProfile} image={iconImage} />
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
          <PostMenuButton meta={postId ? { postId, name, handle, icon, text, time, counts: simpleCounts(likes, postId) } : undefined} />
        </p>
        {replyTo && (
          <p className="text-[15px] leading-5 text-[#71767b]">
            返信先: <span className="text-[#1d9bf0]">{replyTo}</span>さん
          </p>
        )}
        <p className="mt-0.5 text-[15px] leading-5 text-[#e7e9ea]">{text}</p>
        <PostActions {...simpleCounts(likes, postId ?? "")} postId={postId} />
      </div>
    </article>
  );
}
