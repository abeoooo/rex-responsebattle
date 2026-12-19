// このファイルは何をするか：
// 投稿の「⋯（三点リーダー）」を押したときに出すメニュー（通報・ブックマーク・引用を見る）の部品。
// 投稿の部品（ReplyPost・FillerPost・SimplePost・FocusPost）は PostMenuButton を置き、
// app/battle/page.tsx が PostMenuContext.Provider で「開く」働きを渡す。
// 通報とブックマークは、この画面の中だけで覚える（サーバーには送らない）。
// また、投稿の返信・引用は、投稿のIDから決まる見本の投稿（観客の投稿）を使う。

"use client";

import { createContext, useContext, type MouseEvent } from "react";
import { FILLER_POSTS, RELATED_REPLIES, SPECTATOR_REPLIES, type SpectatorReply } from "@/components/timelineFillers";

/** 投稿に出す数字（返信・リポスト・いいね・表示回数）。タイムラインと詳細で同じ数字にするために、ここで決める */
export type Counts = { replies: number; reposts: number; likes: number; views: number };

/** 押された投稿の中身（メニュー・詳細・引用で使う） */
export type PostMeta = {
  postId: string; // 投稿のID（いいねなどと同じ）
  name: string; // 名前
  handle: string; // @ID（返信・引用の中身を決めるのに使う）
  icon: string; // アイコンの文字・絵文字
  text: string; // 本文
  time: string; // 投稿時刻（表示用）
  counts: Counts; // タイムラインで出していた数字（開いたあとも同じ数字を出す）
  topic?: string; // トレンドの検索結果の投稿なら、そのワード（返信の中身に使う）
};

export const PostMenuContext = createContext<((meta: PostMeta) => void) | null>(null);

/** 関係ない投稿（FILLER_POSTS）の数字。FillerPost の表示と同じ式 */
export const fillerCounts = (likes: number): Counts => ({
  replies: Math.round(likes / 40),
  reposts: Math.round(likes / 9),
  likes,
  views: likes * 23,
});

/** 観客の返信など、アイコンが絵文字のふつうの投稿の数字。SimplePost の表示と同じ式 */
export const simpleCounts = (likes: number): Counts => ({
  replies: 0,
  reposts: Math.round(likes / 9),
  likes,
  views: likes * 23 + 15,
});

/** 返信の人（FILLER_POSTS か SPECTATOR_REPLIES から、@ID で探す） */
const authorOf = (handle: string): SpectatorReply | null => {
  const f = FILLER_POSTS.find((p) => p.handle === handle);
  if (f) return { name: f.name, handle: f.handle, icon: f.icon, text: "" };
  return SPECTATOR_REPLIES.find((s) => s.handle === handle) ?? null;
};

/** 投稿への返信（その投稿の内容に合わせて書いたもの。なければ空） */
export const repliesFor = (handle: string): SpectatorReply[] =>
  (RELATED_REPLIES[handle] ?? []).flatMap((r) => {
    const a = authorOf(r.by);
    return a ? [{ name: a.name, handle: a.handle, icon: a.icon, text: r.text }] : [];
  });

/** 投稿のIDから、いつも同じ番号を作る */
const hashOf = (s: string) => {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
};

/** トレンドのワードに出す返信の書き方。ワードを入れて、そのトレンドへの反応にする */
const TOPIC_REPLY_TEMPLATES: ((word: string) => string)[] = [
  (w) => `${w}の続き、どこで見られますか？`,
  (w) => `${w}、私も同じこと考えてました`,
  (w) => `${w}って、もっと詳しく知りたいです`,
  (w) => `${w}の話、朝から気になってました`,
  (w) => `${w}にはまだ言いたいことがあります`,
  (w) => `${w}、これは続報待ちですね`,
];

/** トレンドの検索結果の投稿への返信（ワードごとに、いつも同じ2件） */
const topicRepliesOf = (word: string): SpectatorReply[] => {
  const h = hashOf(word);
  return [0, 1].map((k) => {
    const a = SPECTATOR_REPLIES[(h + k * 3) % SPECTATOR_REPLIES.length];
    const t = TOPIC_REPLY_TEMPLATES[(h + k * 2) % TOPIC_REPLY_TEMPLATES.length];
    return { name: a.name, handle: a.handle, icon: a.icon, text: t(word) };
  });
};

/** 投稿への返信。その人の投稿に決めた返信があればそれ、なければトレンドのワードに合わせた返信 */
export const repliesOfPost = (p: Pick<PostMeta, "handle" | "topic">): SpectatorReply[] => {
  const related = repliesFor(p.handle);
  if (related.length > 0 || !p.topic) return related;
  return topicRepliesOf(p.topic);
};

/** 投稿を引用したポスト（返信と同じ内容を、逆の順番で出す。元の投稿は引用の下に出す） */
export const quotesOfPost = (p: Pick<PostMeta, "handle" | "topic">): SpectatorReply[] => [...repliesOfPost(p)].reverse();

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
