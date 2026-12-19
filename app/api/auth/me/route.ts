// このファイルは何をするか：
// GET /api/auth/me — いまログインしている人の情報を返す。
//   レスポンス: { "enabled": ログインの仕組みが有効か, "user": { "name": 表示名, "iconUrl": アイコンの URL } または null }
// ログインの設定がないとき（ふだんの開発など）は enabled が false になる。

import { NextResponse, connection } from "next/server";
import { getAuthConfig, getSessionUser } from "@/lib/authServer";

const NO_STORE = { "Cache-Control": "no-store" }; // 人によって答えが違うので、覚えさせない

export async function GET(req: Request) {
  // これがないと、ビルドのときに答えが1つに固定されてしまう（設定がない状態の答えが、ずっと返り続ける）。
  // 「リクエストが来てから毎回考える」と Next.js に伝える
  await connection();

  const config = getAuthConfig();
  if (!config) return NextResponse.json({ enabled: false, user: null }, { headers: NO_STORE });

  const user = await getSessionUser(req, config);
  return NextResponse.json({ enabled: true, user: user ? { name: user.name, iconUrl: user.iconUrl } : null }, { headers: NO_STORE });
}
