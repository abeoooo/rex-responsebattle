// このファイルは何をするか：
// 「自分がどの投稿にいいね・リポストしたか」を、投稿の部品どうしで共有するしくみ（React の Context）。
// app/battle/page.tsx が InteractionsContext.Provider で中身を渡し、
// 投稿の下のボタン（components/PostActions.tsx）が useInteractions() で読んで、押されたら付け外しする。
// 投稿は postId（例："turn-3"）で見分ける。

"use client";

import { createContext, useContext } from "react";

export type Interactions = {
  liked: (postId: string) => boolean; // いいね済みか
  reposted: (postId: string) => boolean; // リポスト済みか
  toggleLike: (postId: string) => void; // いいねを付ける／外す
  toggleRepost: (postId: string) => void; // リポストする／取り消す
};

export const InteractionsContext = createContext<Interactions | null>(null);

/** いいね・リポストの状態を読む（Provider の外では null） */
export function useInteractions() {
  return useContext(InteractionsContext);
}
