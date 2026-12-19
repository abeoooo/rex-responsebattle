// このファイルは何をするか：
// 「AIの掲示板」画面（/thread）から、API（/api/thread）を呼んで、AI の住人に新しいスレッドを立ててもらう。
// ブラウザ側で使う。APIキーはサーバー側にしかないので、ここには何も書かない。

import type { Resident, ThreadData } from "@/data/thread";

/** 住人の一覧と、もう立っているスレッドのタイトルを送って、新しいスレッドを1つ受け取る */
export async function requestNewThread(residents: Resident[], existingTitles: string[]): Promise<ThreadData> {
  let res: Response;
  try {
    res = await fetch("/api/thread", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      // 名前とタイプだけ送る（「あなた」の印などは送らない）
      body: JSON.stringify({ residents: residents.map(({ name, type }) => ({ name, type })), existingTitles }),
    });
  } catch {
    throw new Error("通信できませんでした");
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error ?? "スレッドの生成に失敗しました");
  return data as ThreadData;
}
