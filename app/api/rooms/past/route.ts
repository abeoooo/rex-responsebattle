// このファイルは何をするか：
// GET /api/rooms/past — バトルが始まった部屋に参加した人の一覧（新しい順）を返す。
// バトル画面のタイムラインに「過去のレスバのアカウント」として出すのに使う。
// 返すのは名前・タイプ・Discord の表示名だけ（診断の中身やIDは返さない）。

import { NextResponse } from "next/server";
import { listPastParticipants } from "@/lib/roomStore";

const LIMIT = 30; // 一度に返す人数

export async function GET(req: Request) {
  // 人数は ?limit=数字 で変えられる（上限は LIMIT）。リクエストを読むので、毎回データベースを読みにいく
  // ※ try の外で読む（中で読むと、ビルド時の「毎回読む」の合図まで捕まえて、エラーとして記録されるため）
  const requested = Number(new URL(req.url).searchParams.get("limit"));
  const limit = requested > 0 ? Math.min(requested, LIMIT) : LIMIT;
  try {
    const list = await listPastParticipants(limit);
    return NextResponse.json(
      list.map(({ avatar, discordName }) => ({ name: avatar.name, type: avatar.type, discordName })),
    );
  } catch (e) {
    console.error("[api/rooms/past]", e);
    return NextResponse.json([], { status: 500 });
  }
}
