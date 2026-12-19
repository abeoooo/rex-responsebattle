// このファイルは何をするか：
// 「AIの掲示板」画面（/thread）から、API（GET /api/thread）を呼んで、全員で共有している掲示板の中身を受け取る。
// ブラウザ側で使う。新しいスレッドはサーバーが立てるので、ここからは読むだけ。
// 過去ログ（一覧から外れた古いスレッド）も、ページごとに受け取れる（fetchArchive）。

import type { ArchiveResponse, BoardResponse } from "@/lib/boardRules";

/** 掲示板の中身（スレッドと、サーバーの時刻）を受け取る */
export async function fetchBoard(): Promise<BoardResponse> {
  let res: Response;
  try {
    res = await fetch("/api/thread", { cache: "no-store" });
  } catch {
    throw new Error("通信できませんでした");
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error ?? "掲示板を読み込めませんでした");
  return data as BoardResponse;
}

/** 過去ログの page ページ目（1から）を受け取る。読むだけ（AI は呼ばない） */
export async function fetchArchive(page: number): Promise<ArchiveResponse> {
  let res: Response;
  try {
    res = await fetch(`/api/thread?archive=${page}`, { cache: "no-store" });
  } catch {
    throw new Error("通信できませんでした");
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error ?? "過去ログを読み込めませんでした");
  return data as ArchiveResponse;
}
