// このファイルは何をするか：
// Discord のボタンの入口（lib/discordRules.ts）のテスト。
// Discord と実際に通信する部分はここでは試さない（通信なしで確かめられるところだけ）。

import assert from "node:assert/strict";
import { test } from "node:test";
import {
  COMMANDS,
  COMMAND_NAME,
  COMMAND_OPTION_CODE,
  buttonTarget,
  channelUrl,
  commandRoomCode,
  ephemeralReply,
  interactionUser,
  inviteMessage,
  isDiagnosisCommand,
  ticketReply,
  verifyDiscordSignature,
} from "../lib/discordRules.ts";

const toHex = (bytes: ArrayBuffer | Uint8Array) => Buffer.from(bytes as ArrayBuffer).toString("hex");

/** テスト用に、Discord と同じ方式（Ed25519）の鍵を作って、署名する */
async function makeSigner() {
  const pair = (await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"])) as CryptoKeyPair;
  const publicKey = toHex(await crypto.subtle.exportKey("raw", pair.publicKey));
  const sign = async (timestamp: string, body: string) =>
    toHex(await crypto.subtle.sign({ name: "Ed25519" }, pair.privateKey, new TextEncoder().encode(timestamp + body)));
  return { publicKey, sign };
}

// ===== 署名のチェック =====

test("署名：Discord の鍵で署名された知らせは通る", async () => {
  const { publicKey, sign } = await makeSigner();
  const body = JSON.stringify({ type: 1 });
  assert.equal(await verifyDiscordSignature(publicKey, await sign("1700000000", body), "1700000000", body), true);
});

test("署名：中身や時刻を書き換えると通らない", async () => {
  const { publicKey, sign } = await makeSigner();
  const body = JSON.stringify({ type: 1 });
  const signature = await sign("1700000000", body);
  assert.equal(await verifyDiscordSignature(publicKey, signature, "1700000000", JSON.stringify({ type: 3 })), false);
  assert.equal(await verifyDiscordSignature(publicKey, signature, "1700000001", body), false);
});

test("署名：ほかの鍵で署名したもの・署名がないもの・形がおかしいものは通らない", async () => {
  const { publicKey } = await makeSigner();
  const other = await makeSigner();
  const body = "{}";
  assert.equal(await verifyDiscordSignature(publicKey, await other.sign("1", body), "1", body), false);
  assert.equal(await verifyDiscordSignature(publicKey, null, "1", body), false);
  assert.equal(await verifyDiscordSignature(publicKey, "zz", "1", body), false);
  assert.equal(await verifyDiscordSignature("not-a-key", "00", "1", body), false);
});

// ===== 届いた知らせから取り出す =====

test("コマンド：入力された部屋コードを取り出せる", () => {
  const interaction = { type: 2, data: { name: COMMAND_NAME, options: [{ name: COMMAND_OPTION_CODE, type: 3, value: "k7qm" }] } };
  assert.equal(commandRoomCode(interaction), "k7qm");
  assert.equal(commandRoomCode({ type: 2, data: { name: "ほかのコマンド", options: [] } }), null);
  assert.equal(commandRoomCode({ type: 2 }), null);
});

test("コマンド：コードなしでも使える（そのチャンネルを入口として覚える使い方）", () => {
  assert.equal(COMMANDS[0].options[0].required, false);
  // コードを入れなかったとき、Discord は options を送ってこない
  const noCode = { type: 2, data: { name: COMMAND_NAME } };
  assert.equal(isDiagnosisCommand(noCode), true);
  assert.equal(commandRoomCode(noCode), null);
  assert.equal(isDiagnosisCommand({ type: 2, data: { name: "ほかのコマンド" } }), false);
  assert.equal(isDiagnosisCommand({ type: 2 }), false);
});

const buttonId = (roomCode: string | null) =>
  (inviteMessage(roomCode, 14).data.components[0].components[0] as { custom_id: string }).custom_id;

test("ボタン：部屋を決めたボタンからは、その部屋コードを取り出せる", () => {
  assert.deepEqual(buttonTarget({ type: 3, data: { custom_id: buttonId("K7QM") } }), { kind: "room", code: "K7QM" });
  assert.equal(buttonTarget({ type: 3, data: { custom_id: "other:K7QM" } }), null);
  assert.equal(buttonTarget({ type: 3 }), null);
});

test("ボタン：いつでも使えるボタンは、受付中のいちばん新しい部屋が行き先になる", () => {
  assert.deepEqual(buttonTarget({ type: 3, data: { custom_id: buttonId(null) } }), { kind: "latest" });
});

test("押した人：サーバーのニックネームがあれば、それを表示名にする", () => {
  const user = { id: "123456789012345678", username: "taro_01", global_name: "たろう", avatar: null };
  assert.deepEqual(interactionUser({ member: { nick: "たろう＠チームA", user } }), { ...user, global_name: "たろう＠チームA" });
  assert.deepEqual(interactionUser({ member: { nick: null, user } }), user);
  assert.deepEqual(interactionUser({ user }), user); // サーバーの外（DM など）
  assert.equal(interactionUser({}), null);
});

test("チャンネルの URL：サーバーとチャンネルの番号から作る。番号がおかしければ作らない", () => {
  assert.equal(channelUrl({ guild_id: "111", channel_id: "222" }), "https://discord.com/channels/111/222");
  assert.equal(channelUrl({ guild_id: "111" }), null);
  assert.equal(channelUrl({ guild_id: "111/../x", channel_id: "222" }), null);
});

// ===== Discord への返事 =====

test("返事：チャンネルに出すメッセージには、ボタンが1つ付いている", () => {
  const message = inviteMessage("K7QM", 14);
  assert.equal(message.type, 4);
  assert.match(message.data.content, /14の質問/);
  assert.equal(message.data.components[0].components.length, 1);
});

test("返事：押した人への返事は、本人にだけ見えて、リンクのボタンが付いている", () => {
  const reply = ticketReply("https://example.com/x");
  assert.equal(reply.data.flags, 64);
  assert.deepEqual(reply.data.components[0].components[0], { type: 2, style: 5, label: "診断へ進む", url: "https://example.com/x" });
  assert.equal(ephemeralReply("だめです").data.flags, 64);
});

test("内緒：Discord に出す文言に、レスバだと分かる言葉が入っていない", () => {
  const texts = JSON.stringify([COMMANDS, inviteMessage("K7QM", 14), inviteMessage(null, 14), ticketReply("https://example.com/x")]);
  for (const word of ["レスバ", "バトル", "分身", "対戦", "口論"]) {
    assert.ok(!texts.includes(word), `Discord に出す文言に「${word}」が入っています`);
  }
});
