// このファイルは何をするか：
// GET /api/thread/live?opening=最初のつぶやき&name=1人目の名前 — 結果画面（/winner）などが、自分のレスバの「実況スレ」を探すのに使う。
//   返事：{ battleId }  … 保存されているレスバの id（見つからなければ null。見本のバトルは保存しないので null）
// 結果画面は、battleId があれば「掲示板の実況スレを見る」のリンク（/thread?live=battleId）を出す。
// 実況スレそのものは、掲示板を開いたときにサーバーが立てる（app/api/thread/route.ts）。掲示板の画面は、立ったら自動で開く。
// レスバは、最初のつぶやきと1人目の名前が同じものを同じとみなす（lib/pastBattles.ts の isSameBattle。タイムラインと同じ決め方）。

import { NextResponse, connection } from "next/server";
import { listBattlesSince } from "@/lib/battleStore";
import { LIVE_WINDOW } from "@/lib/liveThreadRules";
import { isSameBattle } from "@/lib/pastBattles";

export async function GET(req: Request) {
  await connection(); // 毎回その時点のレスバを探す（作り置きしない）
  const params = new URL(req.url).searchParams;
  const opening = params.get("opening");
  const name = params.get("name") ?? undefined;
  if (!opening || !name) return NextResponse.json({ battleId: null });

  try {
    const battles = await listBattlesSince(Date.now() - LIVE_WINDOW, 50);
    // 同じつぶやき・同じ名前で何回も遊んだときは、いちばん新しいもの
    const found = battles.filter((b) => isSameBattle(b, opening, name)).at(-1);
    return NextResponse.json({ battleId: found?.id ?? null });
  } catch (e) {
    console.error("[api/thread/live]", e);
    return NextResponse.json({ battleId: null }); // 探せなくても、結果画面はそのまま（リンクを出さないだけ）
  }
}
