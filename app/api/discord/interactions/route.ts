// このファイルは何をするか：
// POST /api/discord/interactions — Discord からの知らせを受け取る入口。
// Discord の設定画面の「Interactions Endpoint URL」に、この URL を登録しておく。
// Discord でコマンドが打たれたり、ボタンが押されたりするたびに、Discord がここを呼ぶ。
//
//   コマンド「/タイプ診断」             … そのチャンネルに「診断を始める」ボタンを出し、そこを入口として覚える
//   コマンド「/タイプ診断 コード:XXXX」 … その部屋だけの入口を出す（部屋を同時にいくつも開くとき用）
//   「診断を始める」ボタン              … 押した人にだけ、その人専用の「診断へ進む」リンクを返す
//
// 返事は 3 秒以内に返す決まりなので、ここでは時間のかかることをしない。

import { NextResponse } from "next/server";
import { questions } from "@/data/questions";
import { signTicket, toSessionUser } from "@/lib/authRules";
import { getAuthConfig, getDiscordPublicKey } from "@/lib/authServer";
import {
  InteractionType,
  ResponseType,
  buttonTarget,
  channelUrl,
  commandRoomCode,
  ephemeralReply,
  interactionUser,
  inviteMessage,
  isDiagnosisCommand,
  ticketReply,
  verifyDiscordSignature,
} from "@/lib/discordRules";
import { normalizeRoomCode, type Room } from "@/lib/roomRules";
import { findLatestWaitingRoomCode, getRoom, setDefaultInviteUrl, setRoomInviteUrl } from "@/lib/roomStore";

/** 部屋に入れない理由を、Discord に返す文にする。入れるなら null */
function refusal(room: Room | null): string | null {
  if (!room) return "そのコードの部屋が見つかりません。PC の画面のコードを確認してください。";
  if (room.status !== "waiting") return "この診断は、もう締め切られました。";
  if (room.participants.length >= room.maxPlayers) return "満員になりました。次の回をお待ちください。";
  return null;
}

export async function POST(req: Request) {
  const publicKey = getDiscordPublicKey();
  const config = getAuthConfig();
  if (!publicKey || !config) return NextResponse.json({ error: "Discord の設定がありません" }, { status: 503 });

  // 本当に Discord から来た知らせかを確かめる。合わなければ受け取らない
  const body = await req.text();
  const valid = await verifyDiscordSignature(
    publicKey,
    req.headers.get("x-signature-ed25519"),
    req.headers.get("x-signature-timestamp"),
    body,
  );
  if (!valid) return NextResponse.json({ error: "署名が正しくありません" }, { status: 401 });

  let interaction: { type?: number };
  try {
    interaction = JSON.parse(body);
  } catch {
    return NextResponse.json({ error: "形が正しくありません" }, { status: 400 });
  }

  try {
    // Discord が「この入口は生きているか」を確かめに来たとき
    if (interaction.type === InteractionType.PING) return NextResponse.json({ type: ResponseType.PONG });

    // コマンドが打たれた → チャンネルに入口のボタンを出す
    if (interaction.type === InteractionType.COMMAND) {
      if (!isDiagnosisCommand(interaction)) return NextResponse.json(ephemeralReply("この操作には対応していません。"));
      const url = channelUrl(interaction);
      const rawCode = commandRoomCode(interaction);

      // コードなし → このチャンネルを入口として覚える。これ以降、どの部屋の QR もこのチャンネルを開く
      if (rawCode === null) {
        if (url) await setDefaultInviteUrl(url);
        return NextResponse.json(inviteMessage(null, questions.length));
      }

      // コードあり → その部屋だけの入口にする。その部屋の QR だけが、このチャンネルを開く
      const code = normalizeRoomCode(rawCode);
      if (!code) return NextResponse.json(ephemeralReply("コードが正しくありません。PC の画面に出ている 4 文字を入れてください。"));
      const reason = refusal(await getRoom(code));
      if (reason) return NextResponse.json(ephemeralReply(reason));
      if (url) await setRoomInviteUrl(code, url);
      return NextResponse.json(inviteMessage(code, questions.length));
    }

    // 「診断を始める」が押された → 押した人にだけ、専用のリンクを返す
    if (interaction.type === InteractionType.COMPONENT) {
      const target = buttonTarget(interaction);
      const user = toSessionUser(interactionUser(interaction));
      if (!target || !user) return NextResponse.json(ephemeralReply("うまく受け取れませんでした。もう一度押してください。"));

      // いつでも使えるボタンは、いま受付中の、いちばん新しい部屋へ案内する
      const code = target.kind === "room" ? normalizeRoomCode(target.code) : await findLatestWaitingRoomCode();
      if (!code) {
        return NextResponse.json(
          ephemeralReply(
            target.kind === "room"
              ? "うまく受け取れませんでした。もう一度押してください。"
              : "いまは受け付けていません。会場の画面の準備ができてから、もう一度押してください。",
          ),
        );
      }
      const reason = refusal(await getRoom(code));
      if (reason) return NextResponse.json(ephemeralReply(reason));

      const ticket = await signTicket(user, code, config.clientSecret);
      const url = new URL("/api/auth/discord/ticket", req.url);
      url.searchParams.set("t", ticket);
      return NextResponse.json(ticketReply(url.toString()));
    }

    return NextResponse.json(ephemeralReply("この操作には対応していません。"));
  } catch (e) {
    console.error("[api/discord/interactions]", e);
    return NextResponse.json(ephemeralReply("エラーが発生しました。もう一度試してください。"));
  }
}
