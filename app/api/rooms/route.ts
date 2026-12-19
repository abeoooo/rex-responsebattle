// このファイルは何をするか：
// POST /api/rooms — 新しい部屋を作って返す。PC の待機画面（/host）が最初に呼ぶ。

import { NextResponse } from "next/server";
import { createRoom } from "@/lib/roomStore";

export async function POST() {
  try {
    return NextResponse.json(await createRoom(), { status: 201 });
  } catch (e) {
    console.error("[api/rooms]", e);
    return NextResponse.json({ error: "部屋を作れませんでした。もう一度試してください。" }, { status: 500 });
  }
}
