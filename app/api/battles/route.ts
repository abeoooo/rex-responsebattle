// このファイルは何をするか：
// GET /api/battles — ほかの人たちの「今までのレスバ」を新しい順に返す。
// バトル画面（/battle）のタイムラインに流すのに使う（名前・Discord のアイコン・最初のつぶやき・発言）。
// 人物メモや採点、Discord の ID は返さない（そもそも保存していない。lib/pastBattles.ts）。

import { NextResponse, connection } from "next/server";
import { listRecentBattles } from "@/lib/battleStore";

const LIMIT = 10; // 一度に返すレスバの数

export async function GET() {
  await connection(); // 毎回その時点のレスバを返す（作り置きしない）
  try {
    return NextResponse.json(await listRecentBattles(LIMIT));
  } catch (e) {
    console.error("[api/battles]", e);
    return NextResponse.json([], { status: 500 });
  }
}
