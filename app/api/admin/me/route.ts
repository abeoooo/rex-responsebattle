// このファイルは何をするか：
// GET /api/admin/me — いま見ている人が管理者かどうかを返す。管理画面へのボタン（components/AdminLink.tsx）と、管理画面（/admin）が呼ぶ。
//   レスポンス: { "enabled": ログインの仕組みが有効か, "admin": 管理者か,
//                 "me": ログインしている人の { "id": Discord のユーザーID, "name": 表示名 }（していなければ null） }
// me は本人の情報だけを本人に返す（管理者に登録するときに、自分の ID を確かめるため）。
// 管理者はだれか、の決まりは lib/adminServer.ts にある。

import { NextResponse, connection } from "next/server";
import { checkAdmin } from "@/lib/adminServer";

const NO_STORE = { "Cache-Control": "no-store" }; // 人によって答えが違うので、覚えさせない

export async function GET(req: Request) {
  await connection(); // リクエストが来てから毎回考える（ビルドのときに答えを固定させない）
  const { enabled, user, admin } = await checkAdmin(req);
  return NextResponse.json({ enabled, admin, me: user ? { id: user.id, name: user.name } : null }, { headers: NO_STORE });
}
