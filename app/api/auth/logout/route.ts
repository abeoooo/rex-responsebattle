// このファイルは何をするか：
// POST /api/auth/logout — ログアウトする（ログイン中の印の Cookie を消す）。

import { NextResponse } from "next/server";
import { SESSION_COOKIE } from "@/lib/authServer";

export async function POST() {
  const res = NextResponse.json({ ok: true });
  res.cookies.delete({ name: SESSION_COOKIE, path: "/" });
  return res;
}
