// このファイルは何をするか：
// Discord ログインの、サーバー側だけで使う部品（設定を読む・ログイン中の人を調べる）。
// app/api/ の中からだけ使う。秘密の値（DISCORD_CLIENT_SECRET）を読むので、画面側からは使わないこと。
//
// 必要な環境変数（.env.example を参照）:
//   DISCORD_CLIENT_ID     … Discord に登録したアプリの ID（公開されてよい値）
//   DISCORD_CLIENT_SECRET … そのアプリの秘密の鍵（コードやチャットに書かない）
//   DISCORD_PUBLIC_KEY    … そのアプリの公開鍵（公開されてよい値）。Discord のチャンネルに入口のボタンを出すときに使う
// ID と秘密の鍵の2つが入っているときだけ、ログインが「有効」になる。
// 入っていなければログインなしで動くので、画面の開発（npm run dev）は今まで通りできる。

import { readCookie, verifySession, type SessionUser } from "@/lib/authRules";

/** ログイン中であることを覚えておく Cookie（ブラウザに保存する小さなデータ）の名前 */
export const SESSION_COOKIE = "rex-session";
/** ログインの途中だけ使う Cookie の名前（Discord から戻ってきたのが、本当にこのブラウザかを確かめる） */
export const OAUTH_STATE_COOKIE = "rex-oauth-state";

export type AuthConfig = { clientId: string; clientSecret: string };

/** Discord ログインの設定。入っていなければ null（＝ログインなしで動かす） */
export function getAuthConfig(): AuthConfig | null {
  const clientId = process.env.DISCORD_CLIENT_ID;
  const clientSecret = process.env.DISCORD_CLIENT_SECRET;
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret };
}

/** Discord から届く知らせを確かめるための公開鍵。入っていなければ null（＝Discord のボタンの入口は使わない） */
export function getDiscordPublicKey(): string | null {
  return process.env.DISCORD_PUBLIC_KEY || null;
}

/** リクエストを送ってきた人が、ログイン中なら、その人の情報を返す。ログインしていなければ null */
export async function getSessionUser(req: Request, config: AuthConfig): Promise<SessionUser | null> {
  const token = readCookie(req.headers.get("cookie"), SESSION_COOKIE);
  return verifySession(token, config.clientSecret);
}

/** Discord から戻ってくる先の URL（Discord の設定画面の「Redirects」に登録するもの） */
export function callbackUrl(req: Request): string {
  return new URL("/api/auth/discord/callback", req.url).toString();
}

/** https で動いているか（本番）。Cookie に「https のときだけ送る」という印を付けるかどうかに使う */
export function isHttps(req: Request): boolean {
  return new URL(req.url).protocol === "https:";
}
