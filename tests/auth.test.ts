// このファイルは何をするか：
// Discord ログインの計算部分（lib/authRules.ts）のテスト。
// Discord と実際に通信する部分はここでは試さない（通信なしで確かめられるところだけ）。

import assert from "node:assert/strict";
import { test } from "node:test";
import {
  SESSION_MAX_AGE_SEC,
  discordIconUrl,
  readCookie,
  safeNextPath,
  signSession,
  toSessionUser,
  verifySession,
  type SessionUser,
} from "../lib/authRules.ts";

const SECRET = "test-secret";
const USER: SessionUser = { id: "123456789012345678", name: "たろう", iconUrl: "https://cdn.discordapp.com/embed/avatars/0.png" };
const HASH = "0123456789abcdef0123456789abcdef";

// ===== Discord のユーザー情報 → このアプリで使う形 =====

test("ユーザー情報：表示名（global_name）とアイコンが取り出せる", () => {
  const user = toSessionUser({ id: USER.id, username: "taro_01", global_name: "たろう", avatar: HASH });
  assert.deepEqual(user, { id: USER.id, name: "たろう", iconUrl: `https://cdn.discordapp.com/avatars/${USER.id}/${HASH}.png?size=128` });
});

test("ユーザー情報：表示名がなければユーザー名を使い、アイコンがなければ初期アイコンになる", () => {
  const user = toSessionUser({ id: USER.id, username: "taro_01", global_name: null, avatar: null });
  assert.equal(user?.name, "taro_01");
  assert.match(user?.iconUrl ?? "", /^https:\/\/cdn\.discordapp\.com\/embed\/avatars\/[0-5]\.png$/);
});

test("ユーザー情報：長い名前は20文字までに切る（絵文字も1文字として数える）", () => {
  assert.equal(toSessionUser({ id: USER.id, username: "x", global_name: "あ".repeat(30) })?.name, "あ".repeat(20));
  assert.equal(toSessionUser({ id: USER.id, username: "x", global_name: "🔥".repeat(30) })?.name, "🔥".repeat(20));
});

test("ユーザー情報：形がおかしいものは受け取らない", () => {
  assert.equal(toSessionUser(null), null);
  assert.equal(toSessionUser({ username: "taro" }), null); // ID がない
  assert.equal(toSessionUser({ id: "abc", username: "taro" }), null); // ID が数字でない
  assert.equal(toSessionUser({ id: USER.id, username: "   " }), null); // 名前が空
});

test("ユーザー情報：アイコンの値がおかしいときは、初期アイコンにする（URL に変な文字を混ぜさせない）", () => {
  const user = toSessionUser({ id: USER.id, username: "taro", avatar: "../../evil" });
  assert.match(user?.iconUrl ?? "", /\/embed\/avatars\/[0-5]\.png$/);
});

test("アイコンの URL：動くアイコン（a_ で始まる）もそのまま使える", () => {
  assert.equal(discordIconUrl("1", `a_${HASH}`), `https://cdn.discordapp.com/avatars/1/a_${HASH}.png?size=128`);
});

// ===== ログインのあとに戻る先 =====

test("戻る先：サイトの中のパスだけを通す（外のサイトへは飛ばさない）", () => {
  assert.equal(safeNextPath("/join?room=K7QM"), "/join?room=K7QM");
  assert.equal(safeNextPath("https://evil.example"), "/");
  assert.equal(safeNextPath("//evil.example"), "/");
  assert.equal(safeNextPath("/\\evil.example"), "/");
  assert.equal(safeNextPath(null), "/");
});

// ===== Cookie =====

test("Cookie：名前を指定して値を取り出せる", () => {
  assert.equal(readCookie("a=1; rex-session=abc.def; b=2", "rex-session"), "abc.def");
  assert.equal(readCookie("a=1", "rex-session"), null);
  assert.equal(readCookie(null, "rex-session"), null);
});

// ===== セッション =====

test("セッション：作ったものは、同じ鍵で確かめると元の人に戻る", async () => {
  const token = await signSession(USER, SECRET);
  assert.deepEqual(await verifySession(token, SECRET), USER);
});

test("セッション：中身を書き換えると通らない（ほかの人になりすませない）", async () => {
  const token = await signSession(USER, SECRET);
  const [, signature] = token.split(".");
  const forged = Buffer.from(JSON.stringify({ user: { ...USER, id: "999999", name: "なりすまし" }, exp: Date.now() + 100000 })).toString("base64url");
  assert.equal(await verifySession(`${forged}.${signature}`, SECRET), null);
});

test("セッション：鍵が違うと通らない", async () => {
  const token = await signSession(USER, SECRET);
  assert.equal(await verifySession(token, "another-secret"), null);
});

test("セッション：期限が切れると通らない", async () => {
  const now = Date.now();
  const token = await signSession(USER, SECRET, now);
  assert.deepEqual(await verifySession(token, SECRET, now + (SESSION_MAX_AGE_SEC - 1) * 1000), USER);
  assert.equal(await verifySession(token, SECRET, now + (SESSION_MAX_AGE_SEC + 1) * 1000), null);
});

test("セッション：形がおかしいものは通らない", async () => {
  assert.equal(await verifySession(null, SECRET), null);
  assert.equal(await verifySession("", SECRET), null);
  assert.equal(await verifySession("abc", SECRET), null);
  assert.equal(await verifySession("a.b.c", SECRET), null);
  assert.equal(await verifySession("!!!.???", SECRET), null);
});
