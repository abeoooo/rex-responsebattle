// このファイルは何をするか：
// Discord でログインした人の「性格を推測する材料」（lib/profileHints.ts）と「人物メモ」（lib/persona.ts）を、
// データベースに保存したり読み出したりする。サーバー側（app/api/）からだけ使う。
//
// ※ 材料には、Discord のユーザー名などが入っている（前のログインで保存したものには、連携サービスのアカウント名も入っていることがある）。
//   画面（ブラウザ）や、だれでも読める API（GET /api/rooms/…）には、そのまま返さないこと。
//   使うのは、サーバーの中で AI への指示文を作るときだけ。
//   人物メモは、固有名詞を入れずにまとめたもの。待機画面で開始したときにだけ、分身に付けて返す（レスバの AI に渡すため）。

import type { ProfileHints } from "@/lib/profileHints";
import { getDb } from "@/lib/roomStore";

/** 材料を保存する。同じ人がもう一度ログインしたら、新しいもので上書きする（前に作った人物メモは、新しいものができるまで残す） */
export async function saveProfileHints(discordId: string, hints: ProfileHints): Promise<void> {
  const db = await getDb();
  await db
    .prepare(
      `INSERT INTO profiles (discord_id, hints, updated_at) VALUES (?, ?, ?)
       ON CONFLICT (discord_id) DO UPDATE SET hints = excluded.hints, updated_at = excluded.updated_at`,
    )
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

/** 人物メモを保存する（材料が保存されている人だけ。ログインのときに、材料 → 人物メモの順で保存する） */
export async function savePersona(discordId: string, persona: string): Promise<void> {
  const db = await getDb();
  await db.prepare(`UPDATE profiles SET persona = ?, persona_at = ? WHERE discord_id = ?`).bind(persona, Date.now(), discordId).run();
}

/**
 * 部屋の参加者の、人物メモを読み出す。返すのは「参加者の番号 → 人物メモ」の表。
 * 人物メモがない人（ログインなしの人・まだ作られていない人）は、表に入らない。
 */
export async function getRoomPersonas(roomCode: string): Promise<Map<string, string>> {
  const db = await getDb();
  const { results } = await db
    .prepare(
      `SELECT participants.id AS id, profiles.persona AS persona
       FROM participants JOIN profiles ON profiles.discord_id = participants.discord_id
       WHERE participants.room_code = ? AND profiles.persona IS NOT NULL AND profiles.persona != ''`,
    )
    .bind(roomCode)
    .all<{ id: string; persona: string }>();
  return new Map(results.map((row) => [row.id, row.persona]));
}
