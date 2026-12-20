// このファイルは何をするか：
// lib/threadRules.ts（AI の掲示板で、AI にスレッドを立ててもらうときのルール）のテスト。
// 画面から届くリクエストのチェックと、AI の返事のチェック・手直しが正しく動くかを確かめる。
// あわせて、data/thread.ts のダミーのスレッドが、AI の返事と同じチェックを通るかも確かめる。
// スレの中のレスバ（住人どうしの言い争い）を起こすかどうかの決め方と、指示文への入り方も確かめる。

import assert from "node:assert/strict";
import { test } from "node:test";
import { MOCK_BOARD } from "../data/thread.ts";
import { BOARDS, boardOf } from "../lib/boardRules.ts";
import {
  GUEST_COUNT,
  MAX_POSTS,
  MAX_POST_LENGTH,
  POPULARITY_MOOD,
  THREAD_SYSTEM_PROMPT,
  authorOf,
  buildContinuePrompt,
  buildThreadPrompt,
  parseGeneratedThread,
  parseMorePosts,
  parseThreadRequest,
  pickQuarrel,
  pickTopic,
  QUARREL_MIN_POSTS,
  THREAD_KINDS,
  TOPIC_SEEDS,
} from "../lib/threadRules.ts";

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
  const posts = Array.from({ length: MAX_POSTS + 5 }, () => ({ author: 0, text: "あ".repeat(500) }));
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

// ===== 人気度と通りすがり =====

test("AI の返事：guests を付けると、通りすがりの番号も受け取る（スレ主は住人だけ）", () => {
  const reply = { ...goodReply, posts: [...goodReply.posts, { author: 2 + GUEST_COUNT - 1, text: "通りすがり" }] };
  assert.equal(parseGeneratedThread(reply, 2, { guests: true }).posts.length, 4);
  assert.equal(parseGeneratedThread(reply, 2).posts.length, 3);
  assert.throws(() => parseGeneratedThread({ ...goodReply, createdBy: 2 }, 2, { guests: true }));
});

test("AI の返事：過疎スレは1件だけでもよい（minPosts）", () => {
  const reply = { ...goodReply, posts: goodReply.posts.slice(0, 1) };
  assert.equal(parseGeneratedThread(reply, 2, { minPosts: 1 }).posts.length, 1);
});

test("続きのレス：まだ無い番号への「>>」は消し、空になったレスは捨てる", () => {
  const raw = {
    posts: [
      { author: 0, text: ">>20\nそれな" }, // 21番。20番は前なので残す
      { author: 1, text: ">>23 まだ無い" }, // 22番。23番は後ろなので消す
      { author: 2, text: ">>30" }, // 23番。消すと空になるので捨てる
      { author: 99, text: "範囲外" },
    ],
  };
  const posts = parseMorePosts(raw, 2, 21, 10);
  assert.deepEqual(
    posts.map((p) => p.text),
    [">>20\nそれな", "まだ無い"],
  );
  assert.throws(() => parseMorePosts({ posts: [] }, 2, 21, 10));
});

test("指示文：レスの数と雰囲気、続きの番号が入る", () => {
  const prompt = buildThreadPrompt({ residents, existingTitles: [] }, { count: 2, mood: "dead" });
  assert.match(prompt, /ちょうど2件/);
  assert.match(prompt, new RegExp(POPULARITY_MOOD.dead));
  const more = buildContinuePrompt(residents, "スレ", goodReply.posts, 5, "hot");
  assert.match(more, /4番から8番まで/);
});

test("通りすがり：名前は名無しさんで、ID はスレッドごとに変わり、同じスレッドの同じ番号なら同じ", () => {
  const list = MOCK_BOARD.residents;
  assert.equal(authorOf(list, "a", 0), list[0]);
  const guest = authorOf(list, "a", list.length);
  assert.equal(guest.name, BOARDS[boardOf("a")].nanashi);
  assert.match(guest.id, /^[A-Za-z0-9]{8}$/);
  assert.deepEqual(authorOf(list, "a", list.length), guest);
  assert.notEqual(authorOf(list, "b", list.length).id, guest.id);
  assert.notEqual(authorOf(list, "a", list.length + 1).id, guest.id);
});

test("スレの型とお題のヒント：一覧の中から選ばれ、指示文に板・型・ヒントが入る", () => {
  const picked = pickTopic(() => 0.999);
  assert.equal(picked.kind, THREAD_KINDS.at(-1));
  assert.equal(picked.seed, TOPIC_SEEDS.at(-1));
  const prompt = buildThreadPrompt(
    { residents, existingTitles: [] },
    { count: 8, mood: "normal", board: { label: "グルメ", about: "食べ物の話" }, kind: "愚痴", seed: "カレー" },
  );
  assert.match(prompt, /板：グルメ（食べ物の話）/);
  assert.match(prompt, /スレの型：愚痴/);
  assert.match(prompt, /お題のヒント：カレー/);
});

test("AI の返事：自分やまだ無い番号を指す「>>」は消す（AI が番号を数え違えたとき）", () => {
  const reply = {
    ...goodReply,
    posts: [
      { author: 1, text: "スレ立てたよ" },
      { author: 0, text: ">>1\nおつ" },
      { author: 1, text: ">>3\nありがと" }, // 3番が自分を指している
    ],
  };
  assert.deepEqual(
    parseGeneratedThread(reply, 2).posts.map((p) => p.text),
    ["スレ立てたよ", ">>1\nおつ", "ありがと"],
  );
});

test("レスバ：過疎スレとレスが少ないときは起こさず、議論・論争の型なら必ず起こす", () => {
  const always = () => 0; // いちばん起きやすいくじ
  const never = () => 0.999; // いちばん起きにくいくじ
  assert.equal(pickQuarrel("dead", 20, undefined, always), false, "過疎スレは言い争う相手がいない");
  assert.equal(pickQuarrel("hot", QUARREL_MIN_POSTS - 1, undefined, always), false, "レスが少ないと往復できない");
  assert.equal(pickQuarrel("normal", 12, THREAD_KINDS.find((k) => k.startsWith("論争")), never), true);
  assert.equal(pickQuarrel("normal", 12, THREAD_KINDS.find((k) => k.startsWith("議論")), never), true);
  assert.equal(pickQuarrel("hot", 12, "質問", always), true);
  assert.equal(pickQuarrel("hot", 12, "質問", never), false);
  // 人が集まるスレほど起きやすい
  assert.equal(pickQuarrel("normal", 12, "質問", () => 0.5), false);
  assert.equal(pickQuarrel("hot", 12, "質問", () => 0.5), true);
});

test("レスバ：起こすときだけ、新しいスレと続きの指示文にレスバの注文が入る", () => {
  const req = { residents, existingTitles: [] };
  assert.match(buildThreadPrompt(req, { count: 12, mood: "hot", quarrel: true }), /レスバ：/);
  assert.doesNotMatch(buildThreadPrompt(req, { count: 12, mood: "hot" }), /レスバ：/);
  const posts = [{ author: 0, text: "スレ立て" }];
  assert.match(buildContinuePrompt(residents, "スレ", posts, 10, "hot", "雑談", undefined, true), /レスバ：/);
  assert.doesNotMatch(buildContinuePrompt(residents, "スレ", posts, 10, "hot"), /レスバ：/);
});

test("指示文：イッチの取り違えを防ぎ、続きでは途中のレスバを放っておかないように頼む", () => {
  assert.match(THREAD_SYSTEM_PROMPT, /イッチ」として質問に答えたり話を進めたりするのは、1件目を書いた人だけ/);
  assert.match(buildContinuePrompt(residents, "スレ", goodReply.posts, 5, "normal"), /レスバ.*放っておかない/);
});
