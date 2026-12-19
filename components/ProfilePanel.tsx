// このファイルは何をするか：
// バトル画面の「プロフィール」画面の中身（SNSのプロフィールページの見た目）。
// 上にヘッダー画像、丸いアイコン、名前・@ID・自己紹介・診断の結果・ステータス・フォロー数を出し、
// その下のタブ（ポスト／リポスト／いいね）で、その人の投稿・リポストした投稿・いいねした投稿を一覧にする。
// 投稿の一覧そのものは app/battle/page.tsx から受け取る。

"use client";

import { useState, type ReactNode } from "react";
import FollowButton from "@/components/FollowButton";
import { tl, useLang } from "@/lib/settings";
import { useInteractions } from "@/components/PostInteractions";
import RollingNumber from "@/components/RollingNumber";
import UserIcon from "@/components/UserIcon";

export type ProfileUser = {
  name: string; // 名前
  handle: string; // @ID
  icon: string; // アイコンの文字（名前の1文字目や絵文字）
  iconUrl?: string; // アイコンを画像にするときの画像（public/ の中）
  color: string; // アイコンの背景色（Tailwind のクラス）
  banner: string; // ヘッダー画像のかわりの色（Tailwind のクラス）
  bio: string; // 自己紹介
  tags?: string[]; // 自己紹介の下に出す小さなラベル（タイプ・戦い方など）
  stats?: { label: string; value: number }[]; // ステータス（1〜10）。審判などは省略
  following: number; // フォロー数
  followers: number; // フォロワー数（増えるとドラムロールで転がる）
  isMe?: boolean; // 自分のプロフィールか（フォローボタンのかわりに「プロフィールを編集」を出す）
  joined: string; // 「〇〇年〇月からSNSを利用しています」の部分
};

const TABS = ["ポスト", "リポスト", "いいね"] as const;

// 一覧が空のときの文
const EMPTY: Record<(typeof TABS)[number], [string, string]> = {
  ポスト: ["まだポストはありません", "ポストすると、ここに表示されます。"],
  リポスト: ["まだリポストはありません", "ポストのリポストボタンを押すと、ここに表示されます。"],
  いいね: ["まだいいねはありません", "ポストのハートを押すと、ここに表示されます。"],
};

export default function ProfilePanel({
  user,
  posts,
  reposts,
  likes,
  onSaveProfile,
}: {
  user: ProfileUser;
  posts: ReactNode[]; // 「ポスト」タブの投稿（新しい順）
  reposts: ReactNode[]; // 「リポスト」タブの投稿
  likes: ReactNode[]; // 「いいね」タブの投稿
  onSaveProfile?: (bio: string) => void; // 自己紹介の保存。自分のプロフィールだけ渡す（名前は変えられない）
}) {
  const [tab, setTab] = useState<(typeof TABS)[number]>("ポスト");
  // 自己紹介の編集の中（開いているときだけ使う）
  const [editing, setEditing] = useState(false);
  const [draftBio, setDraftBio] = useState("");
  const ctx = useInteractions();
  const lang = useLang();
  const followers = user.followers + (ctx?.following(user.handle) ? 1 : 0); // 自分がフォローしたら1人増える
  const list = { ポスト: posts, リポスト: reposts, いいね: likes }[tab].filter(Boolean);

  return (
    <>
      {/* ヘッダー画像（色の帯）と、そこに重なる丸いアイコン */}
      <div className={`h-32 ${user.banner}`} />
      <div className="flex items-end justify-between px-4">
        <UserIcon handle={user.handle} icon={user.icon} color={user.color} size={80} textClass="text-3xl" className="-mt-10 border-4 border-black" />
        <div className="mt-3">
          {user.isMe ? (
            <button
              type="button"
              onClick={() => {
                setDraftBio(user.bio);
                setEditing(true);
              }}
              className="rounded-full border border-[#536471] px-4 py-1.5 text-[15px] font-bold active:bg-[#181818]"
            >
              プロフィールを編集
            </button>
          ) : (
            <FollowButton handle={user.handle} />
          )}
        </div>
      </div>

      {/* 名前・自己紹介 */}
      <div className="px-4 pb-3 pt-2">
        {editing ? (
          <form
            className="flex flex-col gap-3 rounded-2xl border border-[#2f3336] p-3"
            onSubmit={(e) => {
              e.preventDefault();
              onSaveProfile?.(draftBio);
              setEditing(false);
            }}
          >
            <p className="text-[20px] font-extrabold leading-6">{user.name}</p>
            <p className="-mt-2 text-[15px] text-[#71767b]">{user.handle}</p>
            <label className="flex flex-col gap-1 text-[13px] text-[#71767b]">
              自己紹介
              <textarea
                value={draftBio}
                maxLength={160}
                rows={4}
                onChange={(e) => setDraftBio(e.target.value)}
                className="rounded-md border border-[#2f3336] bg-transparent px-3 py-2 text-[16px] leading-5 text-[#e7e9ea] outline-none focus:border-[#1d9bf0]"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditing(false)} className="rounded-full border border-[#536471] px-4 py-1.5 text-[15px] font-bold active:bg-[#181818]">
                キャンセル
              </button>
              <button type="submit" className="rounded-full bg-[#eff3f4] px-4 py-1.5 text-[15px] font-bold text-[#0f1419]">
                保存
              </button>
            </div>
          </form>
        ) : (
          <>
            <p className="text-[20px] font-extrabold leading-6">{user.name}</p>
            <p className="text-[15px] text-[#71767b]">{user.handle}</p>
            <p className="mt-3 whitespace-pre-wrap text-[15px] leading-5">{user.bio}</p>
          </>
        )}

        {user.tags && user.tags.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {user.tags.map((t) => (
              <span key={t} className="rounded-full bg-[#16181c] px-2.5 py-1 text-[13px] text-[#1d9bf0]">
                {t}
              </span>
            ))}
          </div>
        )}

        {/* ステータス（診断から決まる強さ） */}
        {user.stats && (
          <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 rounded-2xl border border-[#2f3336] p-3">
            {user.stats.map((s) => (
              <div key={s.label} className="text-[13px]">
                <div className="flex justify-between text-[#71767b]">
                  <span>{s.label}</span>
                  <span className="font-bold text-[#e7e9ea]">{s.value}</span>
                </div>
                <div className="mt-1 h-1 rounded-full bg-[#2f3336]">
                  <div className="h-1 rounded-full bg-[#1d9bf0]" style={{ width: `${s.value * 10}%` }} />
                </div>
              </div>
            ))}
          </div>
        )}

        <p className="mt-3 flex items-center gap-1 text-[15px] text-[#71767b]">
          <span>📅</span> {user.joined}からSNSを利用しています
        </p>
        <p className="mt-2 flex gap-4 text-[15px] text-[#71767b]">
          <span>
            <span className="font-bold text-[#e7e9ea]">{user.following.toLocaleString()}</span> {tl(lang, "フォロー中")}
          </span>
          <span>
            <span className="font-bold text-[#e7e9ea]">
              <RollingNumber value={followers} format={(n) => n.toLocaleString()} />
            </span>{" "}
            {tl(lang, "フォロワー")}
          </span>
        </p>
      </div>

      {/* タブ（ポスト／リポスト／いいね） */}
      <nav className="grid grid-cols-3 border-b border-[#2f3336] text-[15px]">
        {TABS.map((t) => (
          <button key={t} onClick={() => setTab(t)} className="flex justify-center py-4 active:bg-[#181818]">
            <span className={`relative ${tab === t ? "font-bold text-[#e7e9ea]" : "text-[#71767b]"}`}>
              {tl(lang, t)}
              {tab === t && <span className="absolute -bottom-4 left-0 h-1 w-full rounded-full bg-[#1d9bf0]" />}
            </span>
          </button>
        ))}
      </nav>

      {list.length > 0 ? (
        list
      ) : (
        <div className="px-8 py-10">
          <p className="text-[31px] font-extrabold leading-9">{tl(lang, EMPTY[tab][0])}</p>
          <p className="mt-2 text-[15px] text-[#71767b]">{tl(lang, EMPTY[tab][1])}</p>
        </div>
      )}
    </>
  );
}
