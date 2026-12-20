// このファイルは何をするか：
// POST /api/beat — 画面を開いているブラウザからの「見ています」という知らせを受け取って、記録する。
//   リクエスト: { "device": この端末の番号, "path": いま開いている画面の道（例："/thread"） }
//   全部の画面に置いた部品（components/ViewBeat.tsx）が、30秒ごとに呼ぶ。だれでも呼べる。
// 管理画面（/admin）で「いま何台が、どの画面を見ているか」を出すためのもの（lib/adminStore.ts の view_beats に記録する）。
//   ・記録するのは、端末の番号・画面の種類・PC かスマホか・Discord でログインしている人の表示名。接続元（IP アドレス）は記録しない
//   ・おかしな知らせ（端末の番号が変・数えない画面）は、記録せずに捨てる
//   ・記録に失敗しても、画面には関係ないので、エラーにはしない（返事はいつも 204 = 中身なし）

import { deviceKindOf, normalizeDeviceId, screenOfPath } from "@/lib/adminRules";
import { recordBeat } from "@/lib/adminStore";
import { getAuthConfig, getSessionUser } from "@/lib/authServer";

const done = () => new Response(null, { status: 204 });

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => null)) as { device?: unknown; path?: unknown } | null;
    const device = normalizeDeviceId(body?.device);
    const screen = typeof body?.path === "string" ? screenOfPath(body.path) : null;
    if (!device || !screen) return done();

    const config = getAuthConfig();
    const user = config ? await getSessionUser(req, config) : null;
    await recordBeat({ device, screen, kind: deviceKindOf(req.headers.get("user-agent")), user: user?.name ?? null, now: Date.now() });
  } catch (e) {
    console.warn("[api/beat] 記録できませんでした:", e);
  }
  return done();
}
