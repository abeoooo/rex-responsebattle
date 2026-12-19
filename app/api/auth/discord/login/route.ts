// このファイルは何をするか：
// GET /api/auth/discord/login?next=/戻る先 — Discord のログイン画面へ送る。
// GET /api/auth/discord/login?next=/戻る先&format=json — 送らずに、Discord のログイン画面の URL を返す（{ "url": "..." }）。
//   スマホでは、この URL をアプリ用のリンクに直して、画面のボタンから Discord のアプリを開く（lib/discordAppLink.ts）。
//   自動で送る方法だとブラウザの中で開いてしまい、メールアドレスとパスワードを聞かれるので、ボタン用にこの形を用意している。
// 「合言葉（state）」を付けて送り、Discord から戻ってきたときに、このサーバーが作ったものかを確かめる。
// 戻る先（next）も合言葉の中に入れてある（lib/authRules.ts の「ログインの合言葉」を参照）。

import { NextResponse } from "next/server";
import { safeNextPath, signOAuthState } from "@/lib/authRules";
import { callbackUrl, getAuthConfig } from "@/lib/authServer";
import { canGeneratePersona } from "@/lib/personaServer";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const next = safeNextPath(url.searchParams.get("next"));

  const config = getAuthConfig();
  // ログインの設定がなければ、何もせずに戻る（ログインなしで動かしているとき）
  const asJson = url.searchParams.get("format") === "json";
  if (!config) return asJson ? NextResponse.json({ url: next }) : NextResponse.redirect(new URL(next, req.url));

  const authorizeUrl = new URL("https://discord.com/oauth2/authorize");
  authorizeUrl.searchParams.set("response_type", "code");
  authorizeUrl.searchParams.set("client_id", config.clientId);
  // identify … 名前・アイコンなどのプロフィール / connections … 連携しているサービスの一覧 / guilds … 入っているサーバーの一覧
  // （connections と guilds は、その人らしさを推測する材料にする。サーバーは名前だけを使い、保存はしない）
  // guilds は、人物メモを作れる設定のときだけ頼む（使わない許可は求めない）。メールアドレスは頼まない
  authorizeUrl.searchParams.set("scope", canGeneratePersona() ? "identify connections guilds" : "identify connections");
  authorizeUrl.searchParams.set("redirect_uri", callbackUrl(req));
  authorizeUrl.searchParams.set("state", await signOAuthState(next, config.clientSecret));
  authorizeUrl.searchParams.set("prompt", "none"); // 前に許可した人は、許可の画面を飛ばす（アプリ用のリンクでは consent に変える）

  return asJson
    ? NextResponse.json({ url: authorizeUrl.toString() }, { headers: { "Cache-Control": "no-store" } })
    : NextResponse.redirect(authorizeUrl);
}
