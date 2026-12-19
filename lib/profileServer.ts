// このファイルは何をするか：
// ログインのときに、性格を推測する材料（lib/profileHints.ts）を集めて、データベースに保存する。
// サーバー側（app/api/auth/）からだけ使う。
//
// 材料は、Discord のプロフィール（identify の許可でもらえるもの）だけ。
// 連携サービスの一覧や、GitHub の公開プロフィールは、もう見に行かない（頼む許可を identify だけにしたため）。
//
// 材料を集めるのに失敗しても、ログインは止めない（材料なしで進む）。

import { buildProfileHints, type ProfileHints } from "@/lib/profileHints";
import { saveProfileHints } from "@/lib/profileStore";

/**
 * Discord から届いたユーザー情報から、材料を集めて保存する。
 * 保存できた材料を返す（このあと、人物メモを作るのに使う）。集められなかったときは null。
 * 失敗しても例外は投げない（ログインを止めないため）。
 */
export async function collectAndSaveProfileHints(discordId: string, user: unknown): Promise<ProfileHints | null> {
  try {
    const hints = buildProfileHints(user);
    if (hints) await saveProfileHints(discordId, hints);
    return hints;
  } catch (e) {
    console.error("[profile] 材料を保存できませんでした:", e);
    return null;
  }
}
