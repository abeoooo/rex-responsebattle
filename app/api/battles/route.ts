// このファイルは何をするか：
// GET /api/battles — ほかの人たちの「今までのレスバ」を新しい順に返す。
// バトル画面（/battle）のタイムラインに流すのに使う（名前・Discord のアイコン・最初のつぶやき・発言）。
// ふだんは新しい10個。?all=1 を付けると（見るだけモード）、新しい50個まで返す（lib/pastBattles.ts の pastBattleLimit）。
// 人物メモや採点、Discord の ID は返さない（そもそも保存していない。lib/pastBattles.ts）。

import { NextResponse, connection } from "next/server";
import { listRecentBattles } from "@/lib/battleStore";
import { pastBattleLimit } from "@/lib/pastBattles";

export async function GET(req: Request) {
  await connection(); // 毎回その時点のレスバを返す（作り置きしない）
  try {
    return NextResponse.json(await listRecentBattles(pastBattleLimit(new URL(req.url).searchParams)));
  } catch (e) {
    console.error("[api/battles]", e);
    return NextResponse.json([], { status: 500 });
  }
}
