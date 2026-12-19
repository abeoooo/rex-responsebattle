// このファイルは何をするか：
// レスバが終わったあとの「投票」の API。勝敗は、みんなの票で決める（ルールは lib/vote.ts）。
//   GET   /api/rooms/部屋コード/vote?voter=端末の番号 … 投票の様子を返す
//         { ready: true, closed, closesAt, total, counts, myChoice, opening, serverNow }（レスバがまだなら { ready: false, serverNow }）
//         counts（誰に何票）は、締め切ったあとだけ入る。締め切る前は、入った票の数（total）だけ
//   POST  /api/rooms/部屋コード/vote … スマホが票を入れる。{ voterId, choice }（choice = プレイヤーの番号 0〜3）
//         同じ端末がもう一度入れたら、新しいほうで上書きする
//   PATCH /api/rooms/部屋コード/vote … PC の「今すぐ結果発表」。投票を締め切る
// 端末の番号（voterId）は、スマホが最初に作って覚えておく、ランダムな文字（lib/roomClient.ts）。

import { NextResponse } from "next/server";
import { normalizeRoomCode } from "@/lib/roomRules";
import { closeVote, getVoteStatus, saveVote } from "@/lib/roomStore";
import { parseChoice, parseVoterId } from "@/lib/vote";

const MAX_BODY_BYTES = 1_000; // 送られてくる体の大きさの上限（ふつうは 60 バイトほど）
const MAX_PLAYERS_IN_BATTLE = 4; // 番号のおおまかなチェック用（人数に合っているかは、保存するときに確かめる）
const NO_STORE = { "Cache-Control": "no-store" }; // いつも最新を返したいので、ブラウザに覚えさせない

type Params = { params: Promise<{ code: string }> };

export async function GET(req: Request, { params }: Params) {
  const code = normalizeRoomCode((await params).code);
  if (!code) return NextResponse.json({ error: "部屋コードが正しくありません" }, { status: 400 });
  const voterId = parseVoterId(new URL(req.url).searchParams.get("voter"));

  try {
    const status = await getVoteStatus(code, voterId);
    const serverNow = Date.now();
    return NextResponse.json(status ? { ready: true, ...status, serverNow } : { ready: false, serverNow }, { headers: NO_STORE });
  } catch (e) {
    console.error("[api/rooms/vote GET]", e);
    return NextResponse.json({ error: "読み込めませんでした。" }, { status: 500 });
  }
}

export async function POST(req: Request, { params }: Params) {
  const code = normalizeRoomCode((await params).code);
  if (!code) return NextResponse.json({ error: "部屋コードが正しくありません" }, { status: 400 });

  const text = await req.text().catch(() => "");
  let body: { voterId?: unknown; choice?: unknown } | null = null;
  try {
    body = text.length <= MAX_BODY_BYTES ? JSON.parse(text) : null;
  } catch {
    body = null;
  }
  const voterId = parseVoterId(body?.voterId);
  const choice = parseChoice(body?.choice, MAX_PLAYERS_IN_BATTLE);
  if (!voterId || choice === null) return NextResponse.json({ error: "投票の形が正しくありません" }, { status: 400 });

  try {
    const result = await saveVote(code, voterId, choice);
    if (!result.ok) {
      const error = { no_battle: "まだ始まっていません。", closed: "投票はもう締め切りました。", bad_choice: "その人には投票できません。" }[result.reason];
      return NextResponse.json({ error, reason: result.reason }, { status: result.reason === "no_battle" ? 404 : 409 });
    }
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch (e) {
    console.error("[api/rooms/vote POST]", e);
    return NextResponse.json({ error: "投票できませんでした。" }, { status: 500 });
  }
}

export async function PATCH(_req: Request, { params }: Params) {
  const code = normalizeRoomCode((await params).code);
  if (!code) return NextResponse.json({ error: "部屋コードが正しくありません" }, { status: 400 });

  try {
    const found = await closeVote(code);
    if (!found) return NextResponse.json({ error: "レスバが見つかりません" }, { status: 404 });
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch (e) {
    console.error("[api/rooms/vote PATCH]", e);
    return NextResponse.json({ error: "締め切れませんでした。" }, { status: 500 });
  }
}
