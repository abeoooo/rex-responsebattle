// このファイルは何をするか：
// 投稿の詳細画面で、真ん中に大きく出す「選んだ投稿」の部品（SNSの投稿詳細の見た目）。
// 名前の下に本文を大きく出し、投稿時刻・表示回数・リポスト数・いいね数・アクションを並べる。
// onProfile を渡すと、アイコンや名前を押したときにプロフィールを開ける。
// growth（0〜1）を渡すと、数字がその割合だけ出る（投稿直後は少なく、だんだん増える）。

"use client";

import { grown, type PostCounts } from "@/components/likes";
import PostActions from "@/components/PostActions";
import { PostMenuButton } from "@/components/PostMenu";
import { useInteractions } from "@/components/PostInteractions";
import UserIcon from "@/components/UserIcon";
import { PLAYER_BG, type PlayerColor } from "@/lib/players";
import RollingNumber from "@/components/RollingNumber";

type Props = {
  name: string; // 発言した分身の名前
  handle: string; // @から始まるID
  color: PlayerColor; // アイコンの色
  replyTo: string | null; // 返信先の @ID（なければ null）
  text: string; // 本文
  timeLabel: string; // 投稿時刻（例：「11:23 · 2026年12月19日」）
  damage: number; // 与えたダメージ（リポスト数として出す）
  total: number; // 審判の点数の合計（いいね数・表示回数を作るのに使う）
  replies: number; // 返信の数
  onProfile?: () => void; // アイコン・名前を押したときの動き（プロフィールを開く）
  postId?: string; // 投稿のID（渡すと、いいね・リポストを自分で押せる）
  counts?: PostCounts; // 伸びきったときのいいね・リポスト・表示回数（components/likes.ts で計算。省略すると点数から作る）
  growth?: number; // 投稿してからの伸び具合（0〜1）。いいね・リポスト・表示回数がこの割合まで増える
};

export default function FocusPost({ name, handle, color, replyTo, text, timeLabel, damage, total, replies, onProfile, postId, counts, growth = 1 }: Props) {
  const iconColor = PLAYER_BG[color];
  const { likes, reposts, views } = grown(counts ?? { likes: total * 13, reposts: damage, views: total * 211 + 40 }, growth);
  // 自分がいいね・リポストしていたら、上の「件のいいね」なども1つ増やして出す
  const ctx = useInteractions();
  const myLike = ctx && postId && ctx.liked(postId) ? 1 : 0;
  const myRepost = ctx && postId && ctx.reposted(postId) ? 1 : 0;

  return (
    <article className="border-b border-[#2f3336] px-4 pt-3">
      <div onClick={onProfile} className={`flex items-center gap-3 ${onProfile ? "cursor-pointer" : ""}`}>
        <UserIcon handle={handle} icon={name.slice(0, 1)} color={iconColor} textClass="text-[17px]" />
        <div className="min-w-0 flex-1 leading-5">
          <p className="truncate text-[15px] font-bold text-[#e7e9ea]">{name}</p>
          <p className="truncate text-[15px] text-[#71767b]">{handle}</p>
        </div>
        <PostMenuButton meta={postId ? { postId, name, handle, icon: name.slice(0, 1), text, time: timeLabel, counts: { replies, reposts, likes, views } } : undefined} />
      </div>

      {replyTo && (
        <p className="mt-3 text-[15px] text-[#71767b]">
          返信先: <span className="text-[#1d9bf0]">{replyTo}</span>さん
        </p>
      )}
      <p className="mt-3 whitespace-pre-wrap text-[17px] leading-6 text-[#e7e9ea]">{text}</p>

      <p className="mt-4 text-[15px] text-[#71767b]">
        {timeLabel} · <span className="font-bold text-[#e7e9ea]"><RollingNumber value={views} format={(n) => n.toLocaleString()} /></span> 件の表示
      </p>

      <div className="mt-4 flex gap-5 border-t border-[#2f3336] py-3 text-[14px] text-[#71767b]">
        <span>
          <span className="font-bold text-[#e7e9ea]"><RollingNumber value={reposts + myRepost} /></span> 件のリポスト
        </span>
        <span>
          <span className="font-bold text-[#e7e9ea]"><RollingNumber value={likes + myLike} format={(n) => n.toLocaleString()} /></span> 件のいいね
        </span>
      </div>

      <div className="border-t border-[#2f3336] pb-1">
        <PostActions replies={replies} reposts={reposts} likes={likes} views={views} postId={postId} />
      </div>
    </article>
  );
}
