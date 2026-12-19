// このファイルは何をするか：
// lib/prompt.ts（AI への指示文）が、人数に合った中身になっているかを確かめるテスト。
// 指示文に入っていない分身は、レスバに出てこなくなるので、全員が入っていることを確かめる。

import assert from "node:assert/strict";
import { test } from "node:test";
import { MELEE_SYSTEM_PROMPT, SYSTEM_PROMPT, buildUserPrompt, systemPromptFor } from "../lib/prompt.ts";
import { makeAvatar } from "./helpers.ts";

const avatarsOf = (count: number) => Array.from({ length: count }, (_, i) => ({ ...makeAvatar(), name: `分身${i + 1}` }));

test("指示文：2人のときは1対1の指示、3〜4人のときは乱戦の指示を使う", () => {
  assert.equal(systemPromptFor(2), SYSTEM_PROMPT);
  assert.equal(systemPromptFor(3), MELEE_SYSTEM_PROMPT);
  assert.equal(systemPromptFor(4), MELEE_SYSTEM_PROMPT);
});

test("指示文：全員の名前と番号が入っている", () => {
  for (const count of [2, 3, 4]) {
    const prompt = buildUserPrompt(avatarsOf(count), "お題");
    for (let i = 0; i < count; i++) {
      assert.ok(prompt.includes(`speaker ${i}: 分身${i + 1}`), `${count}人のとき、分身${i + 1} が指示文にいません`);
    }
  }
});

test("指示文：乱戦のときだけ、言い返す相手（target）を書かせる", () => {
  assert.ok(!buildUserPrompt(avatarsOf(2), "お題").includes('"target"'));
  assert.ok(buildUserPrompt(avatarsOf(3), "お題").includes('"target"'));
});
