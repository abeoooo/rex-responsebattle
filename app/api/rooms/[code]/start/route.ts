// このファイルは何をするか：
// POST /api/rooms/部屋コード/start — バトルを始める（部屋の状態を「始まった」にする）。
// PC の待機画面で「バトル開始」を押したときに呼ぶ。これ以降、新しい人は参加できなくなる。
//
// 返す部屋の参加者には、人物メモ（avatar.persona。lib/persona.ts）を付ける。
// 待機画面は、この分身をそのままレスバの API に渡すので、レスバの AI がその人らしさを知ることができる。
// 人物メモを付けるのは、この返事だけ（2秒ごとに読まれる GET /api/rooms/部屋コード には付けない）。

import { NextResponse } from "next/server";
import { MIN_PLAYERS_TO_START, normalizeRoomCode } from "@/lib/roomRules";
import { getRoomPersonas } from "@/lib/profileStore";
import { startRoom } from "@/lib/roomStore";

export async function POST(_req: Request, { params }: { params: Promise<{ code: string }> }) {
  const code = normalizeRoomCode((await params).code);
  if (!code) return NextResponse.json({ error: "部屋コードが正しくありません" }, { status: 400 });

  try {
    const result = await startRoom(code);
    if (result.ok) {
      // 人物メモが読めなくても、始めるのは止めない（メモなしで進む）
      const personas = await getRoomPersonas(code).catch((e) => {
        console.error("[api/rooms/start] 人物メモを読めませんでした:", e);
        return new Map<string, string>();
      });
      const participants = result.room.participants.map((participant) => {
        const persona = personas.get(participant.id);
        return persona ? { ...participant, avatar: { ...participant.avatar, persona } } : participant;
      });
      return NextResponse.json({ ...result.room, participants });
    }
    if (result.reason === "not_found") return NextResponse.json({ error: "部屋が見つかりません" }, { status: 404 });
    return NextResponse.json({ error: `${MIN_PLAYERS_TO_START}人以上そろってから始めてください` }, { status: 409 });
  } catch (e) {
    console.error("[api/rooms/start]", e);
    return NextResponse.json({ error: "始められませんでした。もう一度試してください。" }, { status: 500 });
  }
}
