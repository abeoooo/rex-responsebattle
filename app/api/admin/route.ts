// このファイルは何をするか：
// GET /api/admin — 管理画面（/admin）に出す数をまとめて返す。管理者だけが読める。
//   ・いま見ている端末（どの画面を、PC かスマホか、Discord でログインしていればその名前）
//   ・今日の1時間ごとの見られ方、日ごとの遊ばれ方、よく遊んだ人、掲示板の AI の回数と上限
//   返すデータの形は lib/adminRules.ts の AdminStats。
// 管理者でなければ 403（ログインしていなければ 401）を返し、数は一切返さない。
// 読むだけで、何も書き換えない。AI も呼ばない。

import { NextResponse, connection } from "next/server";
import { checkAdmin } from "@/lib/adminServer";
import { readAdminStats } from "@/lib/adminStore";

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(req: Request) {
  await connection(); // リクエストが来てから毎回考える
  const { user, admin } = await checkAdmin(req);
  if (!admin) {
    return NextResponse.json({ error: user ? "管理者だけが見られます" : "ログインしてください" }, { status: user ? 403 : 401, headers: NO_STORE });
  }
  try {
    return NextResponse.json(await readAdminStats(Date.now()), { headers: NO_STORE });
  } catch (e) {
    console.error("[api/admin]", e);
    return NextResponse.json({ error: "読み込めませんでした。もう一度試してください。" }, { status: 500, headers: NO_STORE });
  }
}
