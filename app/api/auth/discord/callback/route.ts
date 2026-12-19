// このファイルは何をするか：
// GET /api/auth/discord/callback — Discord のログイン画面から戻ってくる場所。
// 1. 合言葉（state）が、ログインを始めたときと同じか確かめる
// 2. Discord に「この人は誰か」を聞く（名前とアイコン）
// 3. ログイン中の印（セッション）を Cookie に入れて、元の画面へ戻す
// Discord からもらう一時的な鍵（アクセストークン）は、名前を聞いたら捨てる。どこにも保存しない。

import { NextResponse } from "next/server";
import { SESSION_MAX_AGE_SEC, readCookie, safeNextPath, signSession, toSessionUser } from "@/lib/authRules";
import { OAUTH_STATE_COOKIE, SESSION_COOKIE, callbackUrl, getAuthConfig, isHttps, type AuthConfig } from "@/lib/authServer";

/**
 * ログインに失敗したときに戻す先。スマホの入口（/join）が理由を表示する。
 * 入口から来ていたとき（next が /join?room=…）は、部屋コードを付けたまま戻して、その場でやり直せるようにする
 */
function failedPath(next: string | undefined): string {
  const path = safeNextPath(next);
  return path.startsWith("/join?") ? `${path}&login=failed` : "/join?login=failed";
}

/** Discord に、ログインした人の情報を聞く */
async function fetchDiscordUser(req: Request, config: AuthConfig, code: string): Promise<unknown> {
  const tokenRes = await fetch("https://discord.com/api/oauth2/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      grant_type: "authorization_code",
      code,
      redirect_uri: callbackUrl(req),
    }),
  });
  if (!tokenRes.ok) throw new Error(`Discord のトークン取得に失敗（${tokenRes.status}）`);
  const { access_token: accessToken } = (await tokenRes.json()) as { access_token?: string };
  if (!accessToken) throw new Error("Discord からトークンが返ってきませんでした");

  const userRes = await fetch("https://discord.com/api/users/@me", { headers: { Authorization: `Bearer ${accessToken}` } });
  if (!userRes.ok) throw new Error(`Discord のユーザー情報の取得に失敗（${userRes.status}）`);
  return userRes.json();
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  let saved: { state?: string; next?: string } = {};
  const failed = () => {
    const res = NextResponse.redirect(new URL(failedPath(saved.next), req.url));
    res.cookies.delete({ name: OAUTH_STATE_COOKIE, path: "/api/auth" });
    return res;
  };

  const config = getAuthConfig();
  if (!config) return failed();

  // 合言葉を確かめる（Cookie に入れたものと、Discord から戻ってきたものが同じか）
  try {
    saved = JSON.parse(readCookie(req.headers.get("cookie"), OAUTH_STATE_COOKIE) ?? "{}");
  } catch {
    // Cookie が壊れていたら、失敗として扱う
  }
  const state = url.searchParams.get("state");
  const code = url.searchParams.get("code");
  // code がないのは、許可の画面で「キャンセル」を押したときなど
  if (!code || !state || !saved.state || state !== saved.state) return failed();

  try {
    const user = toSessionUser(await fetchDiscordUser(req, config, code));
    if (!user) throw new Error("Discord のユーザー情報の形が想定と違います");

    const res = NextResponse.redirect(new URL(safeNextPath(saved.next), req.url));
    res.cookies.set(SESSION_COOKIE, await signSession(user, config.clientSecret), {
      httpOnly: true, // 画面側の JavaScript からは読めないようにする
      secure: isHttps(req),
      sameSite: "lax",
      path: "/",
      maxAge: SESSION_MAX_AGE_SEC,
    });
    res.cookies.delete({ name: OAUTH_STATE_COOKIE, path: "/api/auth" });
    return res;
  } catch (e) {
    console.error("[api/auth/discord/callback]", e);
    return failed();
  }
}
