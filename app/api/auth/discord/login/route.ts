// このファイルは何をするか：
// GET /api/auth/discord/login?next=/戻る先 — Discord のログイン画面へ送る。
// GET /api/auth/discord/login?next=/戻る先&format=json — 送らずに、Discord のログイン画面の URL を返す（{ "url": "..." }）。
//   スマホでは、画面のボタン（リンク）を指で押して Discord へ進むと、Discord のアプリが開く。
//   自動で送る方法だとブラウザの中で開いてしまい、メールアドレスとパスワードを聞かれるので、ボタン用にこの形を用意している。
// 「合言葉（state）」を Cookie に入れておき、Discord から戻ってきたときに同じものか確かめる
// （ほかの人が用意したログインを、勝手に使わせないための仕組み）。

import { NextResponse } from "next/server";
import { safeNextPath } from "@/lib/authRules";
import { OAUTH_STATE_COOKIE, callbackUrl, getAuthConfig, isHttps } from "@/lib/authServer";

const STATE_MAX_AGE_SEC = 60 * 10; // ログインの途中でいられる時間（10分）

export async function GET(req: Request) {
  const url = new URL(req.url);
  const next = safeNextPath(url.searchParams.get("next"));

  const config = getAuthConfig();
  // ログインの設定がなければ、何もせずに戻る（ログインなしで動かしているとき）
  const asJson = url.searchParams.get("format") === "json";
  if (!config) return asJson ? NextResponse.json({ url: next }) : NextResponse.redirect(new URL(next, req.url));

  const state = crypto.randomUUID();
  const authorizeUrl = new URL("https://discord.com/oauth2/authorize");
  authorizeUrl.searchParams.set("response_type", "code");
  authorizeUrl.searchParams.set("client_id", config.clientId);
  authorizeUrl.searchParams.set("scope", "identify"); // 名前とアイコンだけ（メールアドレスなどは取らない）
  authorizeUrl.searchParams.set("redirect_uri", callbackUrl(req));
  authorizeUrl.searchParams.set("state", state);
  authorizeUrl.searchParams.set("prompt", "none"); // 前に許可した人は、許可の画面を飛ばす

  const res = asJson
    ? NextResponse.json({ url: authorizeUrl.toString() }, { headers: { "Cache-Control": "no-store" } })
    : NextResponse.redirect(authorizeUrl);
  res.cookies.set(OAUTH_STATE_COOKIE, JSON.stringify({ state, next }), {
    httpOnly: true,
    secure: isHttps(req),
    sameSite: "lax",
    path: "/api/auth",
    maxAge: STATE_MAX_AGE_SEC,
  });
  return res;
}
