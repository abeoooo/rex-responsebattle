// このファイルは何をするか：
// スマホにも、PC と同じレスバを、同じタイミングで見せるための API。
//   PUT   /api/rooms/部屋コード/battle … PC のバトル画面が、受け取ったレスバ（最初のつぶやき＋発言＋勝敗）を部屋に保存する
//   PATCH /api/rooms/部屋コード/battle … PC がスレッドを開いた時刻（サーバーの時計）を送る。{ threadAt }。最初の1回だけ覚える
//                                        レスバができる前は、出る人と最初のつぶやきを送る。{ pending: { avatars, opening } }
//   GET   /api/rooms/部屋コード/battle … スマホが呼ぶ。保存されていれば { ready: true, opening, battle, threadAt }、
//                                        まだなら { ready: false, pending }（pending は、PC がまだ何も送っていなければ null）を返す
// どの返事にも、サーバーの今の時刻（serverNow）を付ける。端末ごとの時計のズレを直すのに使う（lib/sharedBattle.ts）。
// 送られてきたレスバは lib/sharedBattle.ts で形を確かめ、人物メモを外してから保存する（スマホには人物メモを渡さない）。
// 保存できるのは、始まった部屋だけ。

import { NextResponse } from "next/server";
import { normalizeRoomCode } from "@/lib/roomRules";
import { parsePendingBattle, parseSharedBattle, parseThreadAt } from "@/lib/sharedBattle";
import { getPendingBattle, getRoomBattle, savePendingBattle, saveRoomBattle, saveRoomBattleThreadAt } from "@/lib/roomStore";

const MAX_BODY_BYTES = 200_000; // 送られてくるレスバの大きさの上限（ふつうは 20KB ほど）
const NO_STORE = { "Cache-Control": "no-store" }; // いつも最新を返したいので、ブラウザに覚えさせない

type Params = { params: Promise<{ code: string }> };

/** 体（JSON）を読む。大きすぎる・読めないときは null */
async function readJson(req: Request): Promise<unknown> {
  const text = await req.text().catch(() => "");
  if (text.length > MAX_BODY_BYTES) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export async function GET(_req: Request, { params }: Params) {
  const code = normalizeRoomCode((await params).code);
  if (!code) return NextResponse.json({ error: "部屋コードが正しくありません" }, { status: 400 });

  try {
    const saved = await getRoomBattle(code);
    const serverNow = Date.now();
    const body = saved
      ? { ready: true, ...saved.shared, threadAt: saved.threadAt, serverNow }
      : { ready: false, pending: await getPendingBattle(code), serverNow };
    return NextResponse.json(body, { headers: NO_STORE });
  } catch (e) {
    console.error("[api/rooms/battle GET]", e);
    return NextResponse.json({ error: "読み込めませんでした。" }, { status: 500 });
  }
}

export async function PUT(req: Request, { params }: Params) {
  const code = normalizeRoomCode((await params).code);
  if (!code) return NextResponse.json({ error: "部屋コードが正しくありません" }, { status: 400 });

  const shared = parseSharedBattle(await readJson(req));
  if (!shared) return NextResponse.json({ error: "レスバの形が正しくありません" }, { status: 400 });

  try {
    const saved = await saveRoomBattle(code, shared);
    if (!saved) return NextResponse.json({ error: "始まった部屋が見つかりません" }, { status: 404 });
    return NextResponse.json({ ok: true, serverNow: Date.now() }, { headers: NO_STORE });
  } catch (e) {
    console.error("[api/rooms/battle PUT]", e);
    return NextResponse.json({ error: "保存できませんでした。" }, { status: 500 });
  }
}

export async function PATCH(req: Request, { params }: Params) {
  const code = normalizeRoomCode((await params).code);
  if (!code) return NextResponse.json({ error: "部屋コードが正しくありません" }, { status: 400 });

  const body = (await readJson(req)) as { threadAt?: unknown; pending?: unknown } | null;

  // レスバができる前の、出る人と最初のつぶやき
  if (body && "pending" in body) {
    const pending = parsePendingBattle(body.pending);
    if (!pending) return NextResponse.json({ error: "出る人の形が正しくありません" }, { status: 400 });
    try {
      const saved = await savePendingBattle(code, pending);
      if (!saved) return NextResponse.json({ error: "始まった部屋が見つかりません" }, { status: 404 });
      return NextResponse.json({ ok: true, serverNow: Date.now() }, { headers: NO_STORE });
    } catch (e) {
      console.error("[api/rooms/battle PATCH pending]", e);
      return NextResponse.json({ error: "保存できませんでした。" }, { status: 500 });
    }
  }

  const threadAt = parseThreadAt(body?.threadAt, Date.now());
  try {
    await saveRoomBattleThreadAt(code, threadAt); // もう覚えているときは、何も変えない
    return NextResponse.json({ ok: true, serverNow: Date.now() }, { headers: NO_STORE });
  } catch (e) {
    console.error("[api/rooms/battle PATCH]", e);
    return NextResponse.json({ error: "保存できませんでした。" }, { status: 500 });
  }
}
