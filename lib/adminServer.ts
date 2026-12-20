// このファイルは何をするか：
// 「リクエストを送ってきた人は管理者か」を、サーバー側で確かめる部品。app/api/ の中からだけ使う。
// 管理者は、環境変数 ADMIN_DISCORD_IDS に書いた Discord のユーザーID の人（カンマ区切りで何人でも）。
//   例：ADMIN_DISCORD_IDS=123456789012345678
// この環境変数は、コードにも wrangler.jsonc にも書かない（リポジトリは公開されているため）。本番では Cloudflare の秘密の設定に入れる。
// 入っていなければ、管理者はだれもいない（管理画面は、だれにも開けない）。
// Discord ログインの設定（lib/authServer.ts）が無いときも、ログインできないので、管理者はいない。

import { isAdminId, parseAdminIds } from "@/lib/adminRules";
import type { SessionUser } from "@/lib/authRules";
import { getAuthConfig, getSessionUser } from "@/lib/authServer";

export type AdminCheck = {
  enabled: boolean; // Discord ログインの仕組みが有効か
  user: SessionUser | null; // ログインしている人（していなければ null）
  admin: boolean; // その人は管理者か
};

/** リクエストを送ってきた人がだれで、管理者かどうかを調べる */
export async function checkAdmin(req: Request): Promise<AdminCheck> {
  const config = getAuthConfig();
  if (!config) return { enabled: false, user: null, admin: false };
  const user = await getSessionUser(req, config);
  return { enabled: true, user, admin: isAdminId(user?.id, parseAdminIds(process.env.ADMIN_DISCORD_IDS)) };
}
