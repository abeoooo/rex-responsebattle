// このファイルは何をするか：
// 「前に診断した人」を、PC の待機画面から部屋に呼ぶための API。
//   GET    /api/rooms/部屋コード/past            — 呼べる人の一覧を返す   → { "people": PastPerson[] }
//   POST   /api/rooms/部屋コード/past            — 1人呼ぶ { "id": "一覧でもらった番号" } → 呼んだあとの部屋（Room）
//   DELETE /api/rooms/部屋コード/past?id=参加者の番号 — 呼んだ人を外す        → 外したあとの部屋（Room）
//
// 呼べるのは、Discord でログインして診断した人だけ（同じ人は、いちばん新しい結果の1件にまとめる）。
// 呼ぶと、その人の前の結果の写しが、部屋の参加者として追加される。
// 外せるのは、ここで呼んだ人だけ。その場で診断した人は外せない。

import { NextResponse } from "next/server";
import { normalizeRoomCode } from "@/lib/roomRules";
import { callPastPerson, getPastPeople, getRoom, removePastPerson, type CallFailure } from "@/lib/roomStore";

const NO_STORE = { headers: { "Cache-Control": "no-store" } };

const FAILURE: Record<CallFailure, { status: number; error: string }> = {
  not_found: { status: 404, error: "部屋が見つかりません" },
  started: { status: 409, error: "この部屋は、もう締め切られました" },
  full: { status: 409, error: "この部屋は満員です" },
  no_person: { status: 404, error: "その人の結果が見つかりません" },
  already: { status: 409, error: "その人は、もうこの部屋にいます" },
};

type Params = { params: Promise<{ code: string }> };

const badCode = () => NextResponse.json({ error: "部屋コードが正しくありません" }, { status: 400 });

export async function GET(_req: Request, { params }: Params) {
  const code = normalizeRoomCode((await params).code);
  if (!code) return badCode();

  try {
    return NextResponse.json({ people: await getPastPeople(code) }, NO_STORE);
  } catch (e) {
    console.error("[api/rooms/past] GET", e);
    return NextResponse.json({ error: "一覧を読み込めませんでした。" }, { status: 500 });
  }
}

export async function POST(req: Request, { params }: Params) {
  const code = normalizeRoomCode((await params).code);
  if (!code) return badCode();

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    body = null;
  }
  const id = (body as { id?: unknown } | null)?.id;
  if (typeof id !== "string" || id === "" || id.length > 100) {
    return NextResponse.json({ error: "呼ぶ人（id）が正しくありません" }, { status: 400 });
  }

  try {
    const result = await callPastPerson(code, id);
    if (!result.ok) {
      const failure = FAILURE[result.reason];
      return NextResponse.json({ error: failure.error, reason: result.reason }, { status: failure.status });
    }
    return NextResponse.json(await getRoom(code), { status: 201, ...NO_STORE });
  } catch (e) {
    console.error("[api/rooms/past] POST", e);
    return NextResponse.json({ error: "呼べませんでした。もう一度試してください。" }, { status: 500 });
  }
}

export async function DELETE(req: Request, { params }: Params) {
  const code = normalizeRoomCode((await params).code);
  if (!code) return badCode();

  const id = new URL(req.url).searchParams.get("id");
  if (!id || id.length > 100) return NextResponse.json({ error: "外す人（id）が正しくありません" }, { status: 400 });

  try {
    const removed = await removePastPerson(code, id);
    if (!removed) return NextResponse.json({ error: "外せませんでした（その場で診断した人は外せません）" }, { status: 409 });
    return NextResponse.json(await getRoom(code), NO_STORE);
  } catch (e) {
    console.error("[api/rooms/past] DELETE", e);
    return NextResponse.json({ error: "外せませんでした。もう一度試してください。" }, { status: 500 });
  }
}
