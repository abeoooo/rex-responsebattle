// このファイルは何をするか：
// タイムラインに出す「審判の引用ポスト」の部品。
// 審判が分身の発言を引用して、ツッコミ・点数・ダメージをつぶやく見た目にする。

import type { PostCounts } from "@/components/likes";
import PostActions from "@/components/PostActions";
import UserIcon from "@/components/UserIcon";
import { PLAYER_BG, type PlayerColor } from "@/lib/players";
import type { Scores } from "@/types";

type Props = {
  time: string; // 投稿からの時間（例：「今」「6秒」）
  comment: string; // 審判のツッコミ
  scores: Scores; // 審判の点数
  damage: number; // 与えたダメージ
  quotedName: string; // 引用した発言の分身の名前
  quotedHandle: string; // 引用した発言の @ID
  quotedText: string; // 引用した発言の本文
  quotedColor: PlayerColor; // 引用した分身のアイコンの色
  postId?: string; // 投稿のID（渡すと、いいね・リポストを自分で押せる）
  onProfile?: () => void; // 審判のアイコン・名前を押したとき（審判のプロフィールを開く）
  counts?: PostCounts; // いま見えている、いいね・リポスト・表示回数（省略すると点数から作る）
};

export default function JudgePost({ time, comment, scores, damage, quotedName, quotedHandle, quotedText, quotedColor, postId, onProfile, counts }: Props) {
  const total = scores.logic + scores.counter + scores.fun;
  const iconColor = PLAYER_BG[quotedColor];

  return (
    <article className="flex gap-3 border-b border-[#2f3336] px-4 py-3">
      <UserIcon
        handle="@judge"
        icon="👨‍⚖️"
        onClick={(e) => {
          if (!onProfile) return;
          e.stopPropagation();
          onProfile();
        }}
      />

      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <p className="flex min-w-0 items-center gap-1 text-[15px] leading-5">
            <span className="font-bold text-[#e7e9ea]">審判</span>
            {/* 公式マーク（青い丸にチェック） */}
            <svg viewBox="0 0 24 24" className="h-[18px] w-[18px] shrink-0" aria-label="公式">
              <circle cx="12" cy="12" r="10" fill="#1d9bf0" />
              <path d="M7.5 12.5l3 3 6-6.5" fill="none" stroke="white" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span className="truncate text-[#71767b]">@judge · {time}</span>
          </p>
          <span className="shrink-0 leading-5 text-[#71767b]">⋯</span>
        </div>
        <p className="mt-0.5 text-[15px] leading-snug text-[#e7e9ea]">
          {comment}
          <span className="ml-1 font-bold text-[#f4212e]">💥{damage}ダメージ</span>
        </p>
        <p className="mt-1 text-[13px] text-[#1d9bf0]">
          #論理{scores.logic} #反論{scores.counter} #面白さ{scores.fun}
        </p>

        {/* 引用した発言 */}
        <div className="mt-2 rounded-2xl border border-[#2f3336] px-3 py-2.5">
          <p className="flex items-center gap-1 truncate text-[13px]">
            <UserIcon handle={quotedHandle} icon={quotedName.slice(0, 1)} color={iconColor} size={20} textClass="text-[10px]" />
            <span className="truncate font-bold">{quotedName}</span>
            <span className="truncate text-[#71767b]">{quotedHandle}</span>
          </p>
          <p className="mt-1 text-[14px] leading-snug text-[#e7e9ea]">{quotedText}</p>
        </div>

        <PostActions
          replies={0}
          reposts={counts?.reposts ?? damage}
          likes={counts?.likes ?? total * 21}
          views={counts?.views ?? total * 340 + 90}
          postId={postId}
        />
      </div>
    </article>
  );
}
