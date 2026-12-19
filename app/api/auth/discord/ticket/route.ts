// このファイルは何をするか：
// GET /api/auth/discord/ticket?t=チケット — Discord の「診断へ進む」リンクを開いたときに来る場所。
// チケット（Discord のボタンを押した人に渡した、その人専用の入口）を確かめて、
// ログイン中の印（セッション）を Cookie に入れ、部屋の入口（/join）へ進める。
// ボタンを押した時点で、誰が押したかを Discord が教えてくれているので、パスワードの入力は要らない。

import { NextResponse } from "next/server";
import { SESSION_MAX_AGE_SEC, signSession, verifyTicket } from "@/lib/authRules";
import { SESSION_COOKIE, getAuthConfig, isHttps } from "@/lib/authServer";
import { normalizeRoomCode } from "@/lib/roomRules";

export async function GET(req: Request) {
  const failed = () => NextResponse.redirect(new URL("/join?login=expired", req.url));

  const config = getAuthConfig();
  if (!config) return failed();

  const ticket = await verifyTicket(new URL(req.url).searchParams.get("t"), config.clientSecret);
  const code = normalizeRoomCode(ticket?.roomCode);
  if (!ticket || !code) return failed(); // 期限切れ（10分）か、書き換えられたチケット

  const res = NextResponse.redirect(new URL(`/join?room=${code}`, req.url));
  res.cookies.set(SESSION_COOKIE, await signSession(ticket.user, config.clientSecret), {
    httpOnly: true, // 画面側の JavaScript からは読めないようにする
    secure: isHttps(req),
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE_SEC,
  });
  return res;
}
