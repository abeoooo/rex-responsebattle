// このファイルは何をするか：
// lib/adminRules.ts（管理画面の決まりごと）が正しく動くかを確かめるテスト。
// だれが管理者か、URL からどの画面か、端末の番号のチェック、日本時間の日付、数のまとめ方を見る。

import assert from "node:assert/strict";
import { test } from "node:test";
import {
  beatsToMinutes,
  countByScreen,
  deviceKindOf,
  isAdminId,
  jstDay,
  jstHour,
  mergeDays,
  normalizeDeviceId,
  parseAdminIds,
  screenOfPath,
  type Viewer,
} from "../lib/adminRules.ts";

test("管理者の ID：カンマや空白で区切れる。数字でないものは捨てる", () => {
  assert.deepEqual(parseAdminIds("123456789012345678, 222222222222222222"), ["123456789012345678", "222222222222222222"]);
  assert.deepEqual(parseAdminIds(" 123456789012345678\n"), ["123456789012345678"]);
  assert.deepEqual(parseAdminIds("abc, 12, *"), []);
  assert.deepEqual(parseAdminIds(undefined), []);
  assert.deepEqual(parseAdminIds(""), []);
});

test("管理者か：一覧にある ID の人だけ。ログインしていない人・一覧が空のときは false", () => {
  const ids = ["123456789012345678"];
  assert.equal(isAdminId("123456789012345678", ids), true);
  assert.equal(isAdminId("999999999999999999", ids), false);
  assert.equal(isAdminId(null, ids), false);
  assert.equal(isAdminId(undefined, ids), false);
  assert.equal(isAdminId("", [""]), false);
  assert.equal(isAdminId("123456789012345678", []), false);
});

test("どの画面か：URL の道から決める。管理画面は数えない", () => {
  assert.equal(screenOfPath("/thread"), "board");
  assert.equal(screenOfPath("/thread?from=timeline"), "board");
  assert.equal(screenOfPath("/battle"), "disstter");
  assert.equal(screenOfPath("/battle/demo"), "disstter");
  assert.equal(screenOfPath("/winner"), "disstter");
  assert.equal(screenOfPath("/watch"), "disstter");
  assert.equal(screenOfPath("/diagnosis"), "diagnosis");
  assert.equal(screenOfPath("/result"), "diagnosis");
  assert.equal(screenOfPath("/join"), "diagnosis");
  assert.equal(screenOfPath("/host"), "host");
  assert.equal(screenOfPath("/"), "top");
  assert.equal(screenOfPath("/something"), "other");
  assert.equal(screenOfPath("/threads"), "other"); // 名前が似ているだけの別の道
  assert.equal(screenOfPath("/admin"), null);
  assert.equal(screenOfPath("/admin/x"), null);
  assert.equal(screenOfPath("thread"), null);
  assert.equal(screenOfPath("https://example.com/thread"), null);
});

test("端末の種類と番号", () => {
  assert.equal(deviceKindOf("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)"), "phone");
  assert.equal(deviceKindOf("Mozilla/5.0 (Linux; Android 15; Pixel 9)"), "phone");
  assert.equal(deviceKindOf("Mozilla/5.0 (Windows NT 10.0; Win64; x64)"), "pc");
  assert.equal(deviceKindOf(null), "pc");
  assert.equal(normalizeDeviceId("0f8fad5b-d9cb-469f-a165-70867728950e"), "0f8fad5b-d9cb-469f-a165-70867728950e");
  assert.equal(normalizeDeviceId("short"), null);
  assert.equal(normalizeDeviceId("a".repeat(65)), null);
  assert.equal(normalizeDeviceId("abc'; DROP TABLE x"), null);
  assert.equal(normalizeDeviceId(12345678), null);
});

test("日付と時間帯は、日本時間で数える", () => {
  const t = Date.UTC(2026, 11, 19, 15, 30); // 日本時間では 12/20 の 0:30
  assert.equal(jstDay(t), "2026-12-20");
  assert.equal(jstHour(t), 0);
  assert.equal(jstDay(t - 60 * 60 * 1000), "2026-12-19");
  assert.equal(jstHour(t - 60 * 60 * 1000), 23);
});

test("いま見ている端末を、画面ごとに数える（多い順）", () => {
  const v = (screen: Viewer["screen"], kind: Viewer["kind"]): Viewer => ({ device: "abc123", screen, kind, user: null, lastAt: 0 });
  assert.deepEqual(countByScreen([v("board", "pc"), v("disstter", "phone"), v("board", "phone"), v("board", "phone")]), [
    { screen: "board", pc: 1, phone: 2 },
    { screen: "disstter", pc: 0, phone: 1 },
  ]);
  assert.deepEqual(countByScreen([]), []);
});

test("知らせの回数を分数にする（30秒ごとなので、2回で1分）", () => {
  assert.equal(beatsToMinutes(0), 0);
  assert.equal(beatsToMinutes(2), 1);
  assert.equal(beatsToMinutes(120), 60);
});

test("日ごとの数を1日1行にまとめる（新しい日が上。無い数は0）", () => {
  const days = mergeDays([
    [{ day: "2026-12-19", rooms: 66, started: 18 }, { day: "2026-12-20", rooms: 49, started: 34 }],
    [{ day: "2026-12-20", joins: 70, discordUsers: 27 }],
    [{ day: "2026-12-20", viewers: 12 }],
  ]);
  assert.deepEqual(days, [
    { day: "2026-12-20", viewers: 12, rooms: 49, started: 34, joins: 70, discordUsers: 27, battles: 0, votes: 0 },
    { day: "2026-12-19", viewers: 0, rooms: 66, started: 18, joins: 0, discordUsers: 0, battles: 0, votes: 0 },
  ]);
});
