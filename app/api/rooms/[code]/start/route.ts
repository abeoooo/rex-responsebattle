// このファイルは何をするか：
// POST /api/rooms/部屋コード/start — バトルを始める（部屋の状態を「始まった」にする）。
// PC の待機画面で「バトル開始」を押したときに呼ぶ。これ以降、新しい人は参加できなくなる。

import { NextResponse } from "next/server";
import { MIN_PLAYERS_TO_START, normalizeRoomCode } from "@/lib/roomRules";
import { startRoom } from "@/lib/roomStore";

export async function POST(_req: Request, { params }: { params: Promise<{ code: string }> }) {
  const code = normalizeRoomCode((await params).code);
  if (!code) return NextResponse.json({ error: "部屋コードが正しくありません" }, { status: 400 });

  try {
    const result = await startRoom(code);
    if (result.ok) return NextResponse.json(result.room);
    if (result.reason === "not_found") return NextResponse.json({ error: "部屋が見つかりません" }, { status: 404 });
    return NextResponse.json({ error: `${MIN_PLAYERS_TO_START}人以上そろってから始めてください` }, { status: 409 });
  } catch (e) {
    console.error("[api/rooms/start]", e);
    return NextResponse.json({ error: "バトルを始められませんでした。もう一度試してください。" }, { status: 500 });
  }
}
