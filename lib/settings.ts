// このファイルは何をするか：
// 設定（テーマ：自動・ダーク・ライト、言語：日本語・英語）を、この端末に保存して読む。
// 設定画面（components/SettingsPanel.tsx）で変えると、バトル画面全体にすぐ反映される。
// 画面の文字の英語版は、EN の辞書に書いたものだけ。辞書にない文字は日本語のまま出る。
// 新しいライブラリは使わず、React の useSyncExternalStore で、設定の変化を画面に伝えている。

"use client";

import { useSyncExternalStore } from "react";

export type ThemeChoice = "auto" | "dark" | "light"; // auto = 端末の設定に合わせる
export type Lang = "ja" | "en";
export type Settings = { theme: ThemeChoice; lang: Lang };

const KEY = "rex-settings";
const DEFAULT: Settings = { theme: "auto", lang: "ja" };

let current: Settings | null = null; // 一度読んだら、ここに覚えておく（null = まだ読んでいない）
const listeners = new Set<() => void>();

/** 保存された設定を読む（壊れていたら、初期値に戻す） */
function read(): Settings {
  if (current) return current;
  try {
    const raw = window.localStorage.getItem(KEY);
    const saved = raw ? (JSON.parse(raw) as Partial<Settings>) : {};
    current = {
      theme: saved.theme === "dark" || saved.theme === "light" ? saved.theme : "auto",
      lang: saved.lang === "en" ? "en" : "ja",
    };
  } catch {
    current = DEFAULT;
  }
  return current;
}

/** 設定を変えて、保存する。画面にも知らせる */
export function updateSettings(patch: Partial<Settings>) {
  current = { ...read(), ...patch };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    // 保存できなくても、この画面の中では変わる
  }
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** いまの設定（テーマ・言語）。変わると、その部品が描き直される */
export function useSettings(): Settings {
  return useSyncExternalStore(subscribe, read, () => DEFAULT);
}

// 画面の文字の英語版（日本語 → 英語）。ここに無い文字は、日本語のまま出る
const EN: Record<string, string> = {
  ホーム: "Home",
  見つける: "Explore",
  通知: "Notifications",
  メッセージ: "Messages",
  ブックマーク: "Bookmarks",
  プロフィール: "Profile",
  掲示板: "Board",
  設定: "Settings",
  テーマ: "Theme",
  言語: "Language",
  "自動（端末に合わせる）": "Auto (match device)",
  ダーク: "Dark",
  ライト: "Light",
  日本語: "Japanese",
  English: "English",
  // 固定の言葉（投稿の中身は日本語のまま）
  "いまどうしてる？": "What's happening?",
  検索: "Search",
  ポストする: "Post",
  結果を見る: "See results",
  さらに表示: "Show more",
  おすすめユーザー: "Who to follow",
  利用規約: "Terms of Service",
  プライバシーポリシー: "Privacy Policy",
  "利用規約　プライバシーポリシー　Cookieのポリシー　© 2026 レスバ": "Terms of Service  Privacy Policy  Cookie Policy  © 2026 Rex Battle",
  あなた向け: "For you",
  トレンド: "Trending",
  ニュース: "News",
  スポーツ: "Sports",
  "いま話題・トレンド": "Trending now",
  おすすめ: "Recommended",
  フォロー: "Follow",
  フォロー中: "Following",
  フォロー解除: "Unfollow",
  フォロワー: "Followers",
  リポスト: "Reposts",
  いいね: "Likes",
  まだポストはありません: "No posts yet",
  "ポストすると、ここに表示されます。": "Your posts will show up here.",
  "あなた向けのトレンド": "Trends for you",
  // トレンドの「⋯」メニュー
  "このコンテンツは不適切だ": "This content is inappropriate",
  "このコンテンツに興味はない": "Not interested in this content",
  "不適切だと伝えました（ありがとうございます）": "Marked as inappropriate (thank you)",
  投票する: "Vote",
  投票へ: "Go to vote",
  "興味がないと伝えました（ありがとうございます）": "Marked as not interested (thank you)",
};

/** 画面の文字を、言語に合わせて出す */
export function tl(lang: Lang, text: string): string {
  return lang === "en" ? (EN[text] ?? text) : text;
}

/** 件数つきの「○○件のポスト」（英語では「○○ posts」） */
export function postCountLabel(lang: Lang, n: number): string {
  return lang === "en" ? `${n.toLocaleString("en-US")} posts` : `${n.toLocaleString()}件のポスト`;
}

/** 言語だけを読む（画面の部品が、言語に合わせて文字を出すときに使う） */
export function useLang(): Lang {
  return useSettings().lang;
}
