// このファイルは何をするか：
// GET /api/rooms/部屋コード — 部屋の今の状態（誰が参加しているか、始まったか）を返す。
// PC の待機画面が2秒ごとに呼んで、参加者の一覧を更新する。

import { NextResponse } from "next/server";
import { normalizeRoomCode } from "@/lib/roomRules";
import { getRoom } from "@/lib/roomStore";

export async function GET(_req: Request, { params }: { params: Promise<{ code: string }> }) {
  const code = normalizeRoomCode((await params).code);
  if (!code) return NextResponse.json({ error: "部屋コードが正しくありません" }, { status: 400 });

  try {
    const room = await getRoom(code);
    if (!room) return NextResponse.json({ error: "部屋が見つかりません" }, { status: 404 });
    // いつも最新を返したいので、ブラウザに覚えさせない
    return NextResponse.json(room, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[api/rooms/code]", e);
    return NextResponse.json({ error: "部屋を読み込めませんでした。" }, { status: 500 });
  }
}
