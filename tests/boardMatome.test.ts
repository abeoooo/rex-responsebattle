// このファイルは何をするか：
// lib/boardMatome.ts（レスバ画面に流す「3ch速報」のまとめ投稿の中身）のテスト。
// 伸びているスレッドの選び方、引用するレスの選び方、【レスバ勃発】の付け方が正しいかを確かめる。

import assert from "node:assert/strict";
import { test } from "node:test";
import type { SharedThread } from "../lib/boardRules.ts";
import { MATOME_MIN_POSTS, anchorCounts, matomeText, pickMatome, shortLine, toMatome } from "../lib/boardMatome.ts";

const NOW = 1_000_000_000_000;

/** レスを全部「もう見えている」時刻にしたスレッドを作る */
function thread(id: string, title: string, texts: string[], createdAt = NOW - 60 * 60_000): SharedThread {
  return { id, title, createdBy: 0, createdAt, posts: texts.map((text, i) => ({ author: i % 4, text, at: createdAt + i * 1000 })) };
}

test("引用するレス：先頭の >>番号 を外して1行にし、長ければ切る", () => {
  assert.equal(shortLine(">>3 >>5\nそれはない\nまじで"), "それはない まじで");
  assert.equal(shortLine("あ".repeat(50), 10), `${"あ".repeat(10)}…`);
});

test(">> の数え方：同じレスへの返信を数え、自分より後ろの番号は数えない", () => {
  const counts = anchorCounts(["スレ立て", ">>1 >>1\nおつ", ">>2\nそれな", ">>2\nわかる", ">>9\n未来"]);
  assert.equal(counts.get(1), 1, "同じレスに2回書いても1回");
  assert.equal(counts.get(2), 2);
  assert.equal(counts.get(9), undefined);
});

test("まとめの中身：スレ主の1レス目と、いちばん返信されたレスを引用する", () => {
  const t = thread("a", "カレーの話", ["カレーは2日目", ">>1\n作りたて派", ">>2\nは？", ">>2\nわかる", "草"]);
  const m = toMatome(t, NOW)!;
  assert.deepEqual(
    m.lines.map((l) => l.no),
    [1, 2],
  );
  assert.equal(m.count, 5);
  assert.equal(m.title, "カレーの話", "返信が3つ未満なら【レスバ勃発】を付けない");
  assert.match(matomeText(m), /^カレーの話（5レス）\n\n1: カレーは2日目\n2: 作りたて派$/);
});

test("まとめの中身：同じレスに3回以上返信が付いていたら【レスバ勃発】を付ける（もう【】で始まるタイトルには付けない）", () => {
  const posts = ["目玉焼きは醤油", ">>1\n塩やろ", ">>2\nは？", ">>2\n舌おかしい", ">>2\n論点ずらすな"];
  assert.equal(toMatome(thread("a", "目玉焼き", posts), NOW)!.title, "【レスバ勃発】目玉焼き");
  assert.equal(toMatome(thread("b", "【悲報】目玉焼き", posts), NOW)!.title, "【悲報】目玉焼き");
});

test("選び方：レスが少ないスレッドは出さず、勢いが強い順に limit 個まで", () => {
  const few = thread("few", "少ない", Array.from({ length: MATOME_MIN_POSTS - 1 }, () => "あ"));
  const slow = thread("slow", "ゆっくり", Array.from({ length: 6 }, () => "あ"), NOW - 24 * 60 * 60_000);
  const fast = thread("fast", "速い", Array.from({ length: 6 }, () => "あ"));
  const fast2 = thread("fast2", "もっと速い", Array.from({ length: 10 }, () => "あ"));
  assert.deepEqual(
    pickMatome([few, slow, fast, fast2], NOW, 2).map((m) => m.id),
    ["fast2", "fast"],
  );
});

test("選び方：まだ見えていないレスは数えない", () => {
  const t = thread("a", "未来", ["1", "2", "3", "4", "5"], NOW - 2000); // 3件目から先はまだ見えていない
  assert.equal(toMatome(t, NOW), null);
});
