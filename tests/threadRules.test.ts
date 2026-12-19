// このファイルは何をするか：
// lib/threadRules.ts（AI の掲示板で、AI にスレッドを立ててもらうときのルール）のテスト。
// 画面から届くリクエストのチェックと、AI の返事のチェック・手直しが正しく動くかを確かめる。
// あわせて、data/thread.ts のダミーのスレッドが、AI の返事と同じチェックを通るかも確かめる。

import assert from "node:assert/strict";
import { test } from "node:test";
import { MOCK_BOARD } from "../data/thread.ts";
import { MAX_POSTS, MAX_POST_LENGTH, parseGeneratedThread, parseThreadRequest } from "../lib/threadRules.ts";

const residents = [
  { name: "名無しの理屈屋", type: "INTJ" },
  { name: "名無しの理想家", type: "ENFP" },
];

// ===== リクエストのチェック =====

test("リクエスト：正しい形なら、そのまま受け取る", () => {
  const req = parseThreadRequest({ residents, existingTitles: ["休みの日スレ"] });
  assert.deepEqual(req, { residents, existingTitles: ["休みの日スレ"] });
});

test("リクエスト：existingTitles が無くても受け取る（空の一覧として扱う）", () => {
  assert.deepEqual(parseThreadRequest({ residents }).existingTitles, []);
});

test("リクエスト：住人がいない・多すぎる・形がおかしいときはエラー", () => {
  assert.throws(() => parseThreadRequest(null));
  assert.throws(() => parseThreadRequest({ residents: [] }));
  assert.throws(() => parseThreadRequest({ residents: Array(9).fill(residents[0]) }));
  assert.throws(() => parseThreadRequest({ residents: [{ name: "", type: "INTJ" }] }));
  assert.throws(() => parseThreadRequest({ residents: [{ name: "a".repeat(21), type: "INTJ" }] }));
  assert.throws(() => parseThreadRequest({ residents: [{ name: "名無し", type: "ABCD" }] }));
});

// ===== AI の返事のチェック =====

const goodReply = {
  title: "新しいスレ",
  createdBy: 1,
  posts: [
    { author: 1, text: "スレ立てたよ" },
    { author: 0, text: ">>1\nおつ" },
    { author: 1, text: ">>2\nありがと" },
  ],
};

test("AI の返事：正しい形なら、そのまま使う", () => {
  assert.deepEqual(parseGeneratedThread(goodReply, 2), goodReply);
});

test("AI の返事：番号が範囲外のレスと空のレスは捨てる", () => {
  const reply = { ...goodReply, posts: [...goodReply.posts, { author: 5, text: "だれ？" }, { author: 0, text: "  " }] };
  assert.equal(parseGeneratedThread(reply, 2).posts.length, 3);
});

test("AI の返事：1件目はスレッドを立てた住人が書いたことにする", () => {
  const reply = { ...goodReply, posts: [{ author: 0, text: "1件目" }, ...goodReply.posts.slice(1)] };
  assert.equal(parseGeneratedThread(reply, 2).posts[0].author, 1);
});

test("AI の返事：長すぎるレスは切り、多すぎるレスは上限までにする", () => {
  const posts = Array.from({ length: 20 }, () => ({ author: 0, text: "あ".repeat(500) }));
  const thread = parseGeneratedThread({ ...goodReply, posts }, 2);
  assert.equal(thread.posts.length, MAX_POSTS);
  assert.equal(thread.posts[1].text.length, MAX_POST_LENGTH);
});

test("AI の返事：タイトルが無い・スレ主の番号がおかしい・レスが少なすぎるときはエラー", () => {
  assert.throws(() => parseGeneratedThread({ ...goodReply, title: "" }, 2));
  assert.throws(() => parseGeneratedThread({ ...goodReply, createdBy: 2 }, 2));
  assert.throws(() => parseGeneratedThread({ ...goodReply, posts: goodReply.posts.slice(0, 2) }, 2));
});

// ===== ダミーのスレッド =====

test("ダミー：data/thread.ts のスレッドは、どれも AI の返事と同じチェックを通る", () => {
  const n = MOCK_BOARD.residents.length;
  for (const t of [...MOCK_BOARD.threads, ...MOCK_BOARD.ideas]) {
    assert.doesNotThrow(() => parseGeneratedThread(t, n), `「${t.title}」がチェックを通りません`);
    assert.equal(t.posts[0].author, t.createdBy, `「${t.title}」の1件目を、スレ主（${t.createdBy}番）が書いていません`);
  }
});
