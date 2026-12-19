// このファイルは何をするか：
// スマホで Discord のアプリを開くリンク（lib/discordAppLink.ts）のテスト。
// 実際にアプリが開くかは、実機でしか確かめられない。ここでは、リンクの形だけを確かめる。

import assert from "node:assert/strict";
import { test } from "node:test";
import { discordAndroidUrl, discordAppLink, discordAppUrl, phoneKind } from "../lib/discordAppLink.ts";

const WEB =
  "https://discord.com/oauth2/authorize?response_type=code&client_id=42&scope=identify&redirect_uri=https%3A%2F%2Fexample.com%2Fapi%2Fauth%2Fdiscord%2Fcallback&state=abc.def&prompt=none";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const ANDROID = "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36";
const PC = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";

test("端末の種類：iPhone・Android・それ以外を見分ける", () => {
  assert.equal(phoneKind(IPHONE), "iphone");
  assert.equal(phoneKind(ANDROID), "android");
  assert.equal(phoneKind(PC), "other");
});

test("iPhone：アプリ用のリンクになり、中身（アプリの ID・戻り先・合言葉）はそのまま運ばれる", () => {
  const url = discordAppUrl(WEB);
  assert.ok(url.startsWith("discord://-/oauth2/authorize?"));
  const query = new URLSearchParams(url.slice(url.indexOf("?") + 1));
  assert.equal(query.get("client_id"), "42");
  assert.equal(query.get("response_type"), "code");
  assert.equal(query.get("scope"), "identify");
  assert.equal(query.get("redirect_uri"), "https://example.com/api/auth/discord/callback");
  assert.equal(query.get("state"), "abc.def");
});

test("アプリ用のリンクでは、必ず「認証」の画面を出す（prompt=consent）", () => {
  assert.match(discordAppUrl(WEB), /[?&]prompt=consent(&|$)/);
  assert.match(discordAndroidUrl(WEB), /[?&]prompt=consent(&|#)/);
  assert.doesNotMatch(discordAppUrl(WEB), /prompt=none/);
});

test("Android：アプリが入っていないときに開く、ブラウザ用のリンクが付いている", () => {
  const url = discordAndroidUrl(WEB);
  assert.ok(url.startsWith("intent://-/oauth2/authorize?"));
  assert.ok(url.includes("#Intent;scheme=discord;package=com.discord;"));
  assert.ok(url.endsWith(`S.browser_fallback_url=${encodeURIComponent(WEB)};end`));
});

test("端末に合わせたリンク：PC ではアプリを開かない", () => {
  assert.equal(discordAppLink(WEB, IPHONE), discordAppUrl(WEB));
  assert.equal(discordAppLink(WEB, ANDROID), discordAndroidUrl(WEB));
  assert.equal(discordAppLink(WEB, PC), null);
});
