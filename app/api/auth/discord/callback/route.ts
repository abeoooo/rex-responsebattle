// このファイルは何をするか：
// GET /api/auth/discord/callback — Discord のログイン画面から戻ってくる場所。
// 1. 合言葉（state）が、このサーバーが作ったものか確かめる（中に、戻る先が入っている）
// 2. Discord に「この人は誰か」を聞く（名前・アイコンなどのプロフィール。頼んでいる許可は identify だけ）
//    プロフィールは、性格を推測する材料としてデータベースに保存する（lib/profileServer.ts）
// 3. ログイン中の印（セッション）を Cookie に入れて、元の画面へ戻す
// 4. 返事を返したあとで、材料から「人物メモ」を AI に作らせて保存する（lib/personaServer.ts）。
//    数秒かかるので、ログインを待たせないように裏でやる
// Discord からもらう一時的な鍵（アクセストークン）は、名前を聞いたら捨てる。どこにも保存しない。
//
// スマホで Discord のアプリから戻ってくるときは、ログインを始めたときとは別のブラウザ（別のタブ）で
// ここが開くことがある。それでも続きができるように、ブラウザの Cookie には頼らず、合言葉だけで確かめている。

import { getCloudflareContext } from "@opennextjs/cloudflare";
import { NextResponse } from "next/server";
import { SESSION_MAX_AGE_SEC, safeNextPath, signSession, toSessionUser, verifyOAuthState } from "@/lib/authRules";
import { SESSION_COOKIE, callbackUrl, getAuthConfig, isHttps, type AuthConfig } from "@/lib/authServer";
import { generateAndSavePersona } from "@/lib/personaServer";
import { collectAndSaveProfileHints } from "@/lib/profileServer";

/**
 * ログインに失敗したときに戻す先。スマホの入口（/join）が理由を表示する。
 * 入口から来ていたとき（next が /join?room=…）は、部屋コードを付けたまま戻して、その場でやり直せるようにする
 */
function failedPath(next: string | undefined): string {
  const path = safeNextPath(next);
  return path.startsWith("/join?") ? `${path}&login=failed` : "/join?login=failed";
}

/** Discord に、ログインした人の情報（名前・アイコンなどのプロフィール）を聞く */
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

/** 返事を返したあとも続けたい処理を、サーバーに預ける（預けられない環境では、そのまま裏で動かす） */
function runInBackground(task: Promise<void>): void {
  try {
    getCloudflareContext().ctx.waitUntil(task);
  } catch {
    void task; // 例外は task の中で受け止めてあるので、ここでは何もしない
  }
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const config = getAuthConfig();
  if (!config) return NextResponse.redirect(new URL(failedPath(undefined), req.url));

  // 合言葉を確かめる（このサーバーが作ったもので、期限が切れていないか）。中に、戻る先が入っている
  const state = await verifyOAuthState(url.searchParams.get("state"), config.clientSecret);
  const next = state?.next;
  const failed = () => NextResponse.redirect(new URL(failedPath(next), req.url));
  if (!state) return failed();

  // code がないのは、許可の画面で「キャンセル」を押したときなど
  const code = url.searchParams.get("code");
  if (!code) return failed();

  try {
    const discordUser = await fetchDiscordUser(req, config, code);
    const user = toSessionUser(discordUser);
    if (!user) throw new Error("Discord のユーザー情報の形が想定と違います");
    const hints = await collectAndSaveProfileHints(user.id, discordUser);
    // 人物メモは、返事を返したあとで作る（診断に3分ほどかかるので、その間にできあがる）
    if (hints) runInBackground(generateAndSavePersona(user.id, hints, user.iconUrl));

    const res = NextResponse.redirect(new URL(safeNextPath(next), req.url));
    res.cookies.set(SESSION_COOKIE, await signSession(user, config.clientSecret), {
      httpOnly: true, // 画面側の JavaScript からは読めないようにする
      secure: isHttps(req),
      sameSite: "lax",
      path: "/",
      maxAge: SESSION_MAX_AGE_SEC,
    });
    return res;
  } catch (e) {
    console.error("[api/auth/discord/callback]", e);
    return failed();
  }
}
