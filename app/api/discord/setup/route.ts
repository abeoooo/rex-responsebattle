// このファイルは何をするか：
// POST /api/discord/setup — Discord に、このアプリのコマンド（/タイプ診断）を登録する。
// 最初に1回と、コマンドの定義（lib/discordRules.ts の COMMANDS）を変えたときに呼ぶ。
//   例: curl -X POST https://公開先/api/discord/setup
//
// 登録する中身は COMMANDS に決め打ちなので、誰が何回呼んでも結果は同じ（外から中身を変えることはできない）。

import { NextResponse } from "next/server";
import { getAuthConfig } from "@/lib/authServer";
import { COMMANDS } from "@/lib/discordRules";

export async function POST() {
  const config = getAuthConfig();
  if (!config) return NextResponse.json({ error: "Discord の設定がありません" }, { status: 503 });

  try {
    // コマンドを登録するための、一時的な鍵をもらう
    const tokenRes = await fetch("https://discord.com/api/oauth2/token", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Authorization: `Basic ${btoa(`${config.clientId}:${config.clientSecret}`)}`,
      },
      body: new URLSearchParams({ grant_type: "client_credentials", scope: "applications.commands.update" }),
    });
    if (!tokenRes.ok) throw new Error(`Discord のトークン取得に失敗（${tokenRes.status}）`);
    const { access_token: accessToken } = (await tokenRes.json()) as { access_token?: string };
    if (!accessToken) throw new Error("Discord からトークンが返ってきませんでした");

    // コマンドの一覧を、まるごと置き換える
    const res = await fetch(`https://discord.com/api/v10/applications/${config.clientId}/commands`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify(COMMANDS),
    });
    if (!res.ok) throw new Error(`コマンドの登録に失敗（${res.status}）: ${(await res.text()).slice(0, 300)}`);

    return NextResponse.json({ ok: true, commands: COMMANDS.map((command) => command.name) });
  } catch (e) {
    console.error("[api/discord/setup]", e);
    return NextResponse.json({ error: "コマンドを登録できませんでした" }, { status: 500 });
  }
}
