// このファイルは何をするか：
// Discord でログインした人の「性格を推測する材料」（lib/profileHints.ts）を、データベースに保存したり読み出したりする。
// サーバー側（app/api/）からだけ使う。
//
// ※ 材料には、連携しているサービスのアカウント名などが入っている。
//   画面（ブラウザ）や、だれでも読める API（GET /api/rooms/…）には、そのまま返さないこと。
//   使うのは、サーバーの中で AI への指示文を作るときだけ。

import type { ProfileHints } from "@/lib/profileHints";
import { getDb } from "@/lib/roomStore";

/** 材料を保存する。同じ人がもう一度ログインしたら、新しいもので上書きする */
export async function saveProfileHints(discordId: string, hints: ProfileHints): Promise<void> {
  const db = await getDb();
  await db
    .prepare(`INSERT OR REPLACE INTO profiles (discord_id, hints, updated_at) VALUES (?, ?, ?)`)
    .bind(discordId, JSON.stringify(hints), Date.now())
    .run();
}

/** 材料を読み出す。なければ null */
export async function getProfileHints(discordId: string): Promise<ProfileHints | null> {
  const db = await getDb();
  const row = await db.prepare(`SELECT hints FROM profiles WHERE discord_id = ?`).bind(discordId).first<{ hints: string }>();
  if (!row) return null;
  try {
    return JSON.parse(row.hints) as ProfileHints;
  } catch {
    return null;
  }
}
