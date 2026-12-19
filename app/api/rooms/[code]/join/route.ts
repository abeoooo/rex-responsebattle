// このファイルは何をするか：
// POST /api/rooms/部屋コード/join — 分身を部屋に送る（部屋に参加する）。
// スマホで診断が終わったときに呼ぶ。
//   リクエスト: { "avatar": Avatar }
//   レスポンス: { "participantId": "参加者の番号" }
//
// Discord ログインが有効なときは、ログインしている人だけが参加できる。
// そのとき、名前は Discord の表示名に置き換え、アイコンも一緒に保存する
// （名前やアイコンは、スマホから送られてきたものではなく、サーバーが Discord に確かめたものを使う）。

import { NextResponse } from "next/server";
import { normalizeRoomCode, parseAvatar } from "@/lib/roomRules";
import { getAuthConfig, getSessionUser } from "@/lib/authServer";
import { joinRoom, type JoinFailure } from "@/lib/roomStore";

const FAILURE: Record<JoinFailure, { status: number; error: string }> = {
  not_found: { status: 404, error: "部屋が見つかりません" },
  started: { status: 409, error: "この部屋は、もう締め切られました" },
  full: { status: 409, error: "この部屋は満員です" },
};

export async function POST(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const code = normalizeRoomCode((await params).code);
  if (!code) return NextResponse.json({ error: "部屋コードが正しくありません" }, { status: 400 });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    body = null;
  }
  const avatar = parseAvatar((body as { avatar?: unknown } | null)?.avatar);
  if (!avatar) return NextResponse.json({ error: "診断結果（avatar）の形が正しくありません" }, { status: 400 });

  try {
    const config = getAuthConfig();
    const user = config ? await getSessionUser(req, config) : null;
    if (config && !user) {
      return NextResponse.json({ error: "ログインが切れました。もう一度 QR コードを読み取ってください。", reason: "login_required" }, { status: 401 });
    }
    if (user) avatar.name = user.name;

    const result = await joinRoom(code, avatar, user);
    if (!result.ok) {
      const failure = FAILURE[result.reason];
      return NextResponse.json({ error: failure.error, reason: result.reason }, { status: failure.status });
    }
    return NextResponse.json({ participantId: result.participantId }, { status: 201 });
  } catch (e) {
    console.error("[api/rooms/join]", e);
    return NextResponse.json({ error: "部屋に参加できませんでした。もう一度試してください。" }, { status: 500 });
  }
}
