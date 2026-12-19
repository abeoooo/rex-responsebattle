// このファイルは何をするか：
// POST /api/rooms/部屋コード/enter — 「この人が診断を始めた」と部屋に知らせる。
// スマホの入口（/join）が、ログインを確かめたあとに呼ぶ。PC の待機画面に、その人が「診断中」として出る。
//   レスポンス: { "ok": true }
//
// 名前とアイコンは、スマホから送られてきたものではなく、ログイン中の印（セッション）から取る。
// ログインの仕組みが動いていないとき・ログインしていないときは、何もしない（誰なのか分からないため）。

import { NextResponse } from "next/server";
import { normalizeRoomCode } from "@/lib/roomRules";
import { getAuthConfig, getSessionUser } from "@/lib/authServer";
import { enterRoom } from "@/lib/roomStore";

export async function POST(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const code = normalizeRoomCode((await params).code);
  if (!code) return NextResponse.json({ error: "部屋コードが正しくありません" }, { status: 400 });

  try {
    const config = getAuthConfig();
    const user = config ? await getSessionUser(req, config) : null;
    if (user) await enterRoom(code, user);
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[api/rooms/enter]", e);
    return NextResponse.json({ error: "部屋に知らせられませんでした。" }, { status: 500 });
  }
}
