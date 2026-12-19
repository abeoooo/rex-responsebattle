// このファイルは何をするか：
// バトル画面の発言を「SNSの投稿」風に表示する部品（黒背景・SNSのダークモードの配色）。
// 左にアイコン（名前の1文字目）、右に名前・@ID・時間・返信先・本文・アクション（返信/リポスト/いいね/表示回数）。
// thread が true のときは、アイコンの下に次の発言へつながる縦線を引く（返信スレッドの見た目）。
// judge を渡すと、本文の下に審判のひとことを「補足情報」の枠で出す。
// onClick を渡すと、押せる投稿になる（押すとその投稿の詳細へ進む）。
// onProfile を渡すと、アイコンや名前を押したときにプロフィールを開ける。
// growth（0〜1）を渡すと、いいね・リポスト・表示回数がその割合だけ出る（投稿直後は少なく、だんだん増える）。

import type { MouseEvent } from "react";
import { grown, type PostCounts } from "@/components/likes";
import PostActions from "@/components/PostActions";
import { PostMenuButton } from "@/components/PostMenu";
import UserIcon from "@/components/UserIcon";
import { PLAYER_BG, type PlayerColor } from "@/lib/players";

type Props = {
  name: string; // 発言した分身の名前
  handle: string; // @から始まるID（例：@player1）
  time: string; // 投稿からの時間（例：「今」「6秒」）
  replyTo: string | null; // 返信先の @ID（なければ null）
  text: string; // 発言内容
  color: PlayerColor; // アイコンの色（プレイヤー1 = 赤、2 = 青、3 = 緑、4 = 紫）
  damage: number; // この発言で相手に与えたダメージ（リポスト数として出す）
  total: number; // 審判の点数の合計（0〜30。いいね数・表示回数を作るのに使う）
  replies: number; // この発言への返信の数
  counts?: PostCounts; // 伸びきったときのいいね・リポスト・表示回数（components/likes.ts で計算。省略すると点数から作る）
  growth?: number; // 投稿してからの伸び具合（0〜1）。いいね・リポスト・表示回数がこの割合まで増える
  thread: boolean; // 次の発言へつながる縦線を引くか
  judge?: string; // 審判のひとこと（出さないときは省略）
  onClick?: () => void; // 押したときの動き（押せない投稿なら省略）
  onProfile?: () => void; // アイコン・名前を押したときの動き（プロフィールを開く）
  postId?: string; // 投稿のID（渡すと、いいね・リポストを自分で押せる）
};

export default function ReplyPost({ name, handle, time, replyTo, text, color, damage, total, replies, thread, judge, onClick, onProfile, postId, counts, growth = 1 }: Props) {
  const iconColor = PLAYER_BG[color];
  const { likes, reposts, views } = grown(counts ?? { likes: total * 13, reposts: damage, views: total * 211 + 40 }, growth);
  // アイコン・名前を押したら、投稿全体の onClick は動かさずにプロフィールを開く
  const openProfile = onProfile
    ? (e: MouseEvent) => {
        e.stopPropagation();
        onProfile();
      }
    : undefined;

  return (
    <article
      onClick={onClick}
      className={`flex gap-3 px-4 pt-3 ${thread ? "" : "border-b border-[#2f3336] pb-3"} ${onClick ? "cursor-pointer active:bg-[#080808]" : ""}`}
    >
      {/* 左側：アイコンと、次の発言へつながる線 */}
      <div className="flex flex-col items-center">
        <UserIcon handle={handle} icon={name.slice(0, 1)} color={iconColor} textClass="text-[17px]" onClick={openProfile} />
        {thread && <div className="mt-1 w-0.5 flex-1 bg-[#333639]" />}
      </div>

      {/* 右側：名前・本文・アクション */}
      <div className={`min-w-0 flex-1 ${thread ? "pb-3" : ""}`}>
        <div className="flex items-start justify-between gap-2">
          <p className="flex min-w-0 items-center gap-1 text-[15px] leading-5">
            <span onClick={openProfile} className="cursor-pointer truncate font-bold text-[#e7e9ea] hover:underline">
              {name}
            </span>
            <span className="truncate text-[#71767b]">
              {handle} · {time}
            </span>
          </p>
          <PostMenuButton meta={postId ? { postId, name, handle, icon: name.slice(0, 1), text, time, counts: { replies, reposts, likes, views } } : undefined} />
        </div>
        {replyTo && (
          <p className="text-[15px] leading-5 text-[#71767b]">
            返信先: <span className="text-[#1d9bf0]">{replyTo}</span>さん
          </p>
        )}
        <p className="mt-0.5 whitespace-pre-wrap text-[15px] leading-5 text-[#e7e9ea]">{text}</p>

        {/* 審判のひとこと（SNSの「補足情報」のような枠） */}
        {judge && (
          <div className="mt-3 overflow-hidden rounded-2xl border border-[#2f3336]">
            <p className="flex items-center gap-1.5 bg-[#16181c] px-3 py-2 text-[13px] font-bold text-[#e7e9ea]">
              <span>👨‍⚖️</span> 審判がコメントを追加しました
            </p>
            <p className="px-3 py-2 text-[14px] leading-5 text-[#e7e9ea]">
              {judge}
              <span className="ml-1 font-bold text-[#f4212e]">💥{damage}ダメージ</span>
            </p>
          </div>
        )}

        <PostActions
          replies={replies}
          reposts={reposts}
          likes={likes}
          views={views}
          postId={postId}
        />
      </div>
    </article>
  );
}
