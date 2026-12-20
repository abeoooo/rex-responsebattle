// このファイルは何をするか：
// lib/prompt.ts（AI への指示文）が、人数に合った中身になっているかを確かめるテスト。
// 指示文に入っていない分身は、レスバに出てこなくなるので、全員が入っていることを確かめる。
// 思想を強くするための「信念」「折れ方」と、主張を曲げないルールが入っていることも確かめる。
// 感情的な、どろどろした言い合いにするルールと、それでも禁止していることが入っていることも確かめる。
// 全員の目的が「相手を論破すること」になっていることも確かめる。
// 正しさの議論ではなく、子どものケンカのような気持ちのぶつかり合いになっていることも確かめる。

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Avatar } from "../types/index.ts";
import { MELEE_SYSTEM_PROMPT, SYSTEM_PROMPT, beliefOf, buildUserPrompt, stanceOf, systemPromptFor } from "../lib/prompt.ts";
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

test("指示文：ふだんの言葉で言い合い、専門用語のたとえを使わない。「本人らしさ」は全体で1〜2回だけ（1対1・乱戦とも）", () => {
  for (const prompt of [SYSTEM_PROMPT, MELEE_SYSTEM_PROMPT]) {
    assert.match(prompt, /ふだんの言葉/);
    assert.match(prompt, /専門用語やカタカナ語のたとえ/);
    assert.match(prompt, /レスバ全体で1〜2回だけ/);
    assert.doesNotMatch(prompt, /ゲームにたとえて反論する/);
  }
});

test("指示文：興味のジャンルの用語やたとえ（バグ・ガチャなど）で話さない（1対1・乱戦とも）", () => {
  for (const prompt of [SYSTEM_PROMPT, MELEE_SYSTEM_PROMPT]) assert.match(prompt, /その用語やたとえ（バグ・スペック・ガチャ・アップデートなど）で話さない/);
});

test("信念：診断のスコアがいちばん強い2つの軸から作る", () => {
  const base = makeAvatar().profile;
  // T（+9）と N（-7）がいちばん強い → T と N の信念
  const belief = beliefOf({ ...base, scores: { EI: 1, SN: -7, TF: 9, JP: -3 } });
  assert.match(belief, /筋が通っているかがすべて/);
  assert.match(belief, /そもそも何のためか/);
  assert.doesNotMatch(belief, /白黒はっきり|決めつけは嫌い|黙ったら負け|数より質/);
  // F（-9）と E（+5）
  const belief2 = beliefOf({ ...base, scores: { EI: 5, SN: 1, TF: -9, JP: 3 } });
  assert.match(belief2, /人の気持ちを置き去りにする/);
  assert.match(belief2, /黙ったら負け/);
});

test("折れ方：打たれ強さで変わる", () => {
  assert.match(stanceOf("鉄メンタル"), /引かない/);
  assert.match(stanceOf("普通"), /「でも」で自分の主張に戻す/);
  assert.match(stanceOf("繊細"), /話をずらす/);
});

test("指示文：各分身の信念と折れ方が入り、主張を曲げないルールがある（1対1・乱戦とも）", () => {
  for (const count of [2, 3]) {
    const prompt = buildUserPrompt(avatarsOf(count), "お題");
    assert.equal(prompt.match(/信念: /g)?.length, count);
    assert.equal(prompt.match(/折れ方: /g)?.length, count);
  }
  for (const prompt of [SYSTEM_PROMPT, MELEE_SYSTEM_PROMPT]) {
    assert.match(prompt, /「信念」を土台に言い返す/);
    assert.match(prompt, /主張は最後まで曲げない/);
    assert.match(prompt, /「折れ方」に従う/);
  }
});

test("指示文：診断の結果（profile）が無い分身でも、信念を付けずに指示文を作れる", () => {
  const old = { ...makeAvatar(), profile: undefined } as unknown as Avatar;
  const prompt = buildUserPrompt([old, makeAvatar()], "お題");
  assert.equal(prompt.match(/信念: /g)?.length, 1);
});

test("指示文：だんだん感情的になる泥沼のルールがあり、それでも差別や脅しは禁止している（1対1・乱戦とも）", () => {
  for (const prompt of [SYSTEM_PROMPT, MELEE_SYSTEM_PROMPT]) {
    assert.match(prompt, /だんだん感情的になる/);
    assert.match(prompt, /冷静な討論にしない/);
    assert.match(prompt, /相手を悪者にする/);
    assert.match(prompt, /前の発言を引っ張り出す/);
    assert.match(prompt, /差別・容姿や生まれへの悪口・下品な表現・脅し・実在の人物への攻撃は禁止/);
    assert.doesNotMatch(prompt, /悪口は軽いノリにとどめ/);
  }
});

test("指示文：全員の目的が「相手を論破すること」になっていて、「はい論破」は全体で1〜2回まで（1対1・乱戦とも）", () => {
  for (const prompt of [SYSTEM_PROMPT, MELEE_SYSTEM_PROMPT]) {
    assert.match(prompt, /各分身の目的は、相手を論破すること/);
    assert.match(prompt, /どの返しも、相手を詰めるために言う/);
    assert.match(prompt, /矛盾を突く/);
    assert.match(prompt, /相手が実際に言った発言からだけ取る/);
    assert.match(prompt, /「はい論破」そのものは全体で1〜2回まで/);
    assert.match(prompt, /負けを認めずに論破し返そうとする/);
  }
});

test("指示文：話がずれないように、先に各自の主張（stances）を書かせ、持ち主の入れ替え・言っていないことへの返しを禁じる（1対1・乱戦とも）", () => {
  for (const prompt of [SYSTEM_PROMPT, MELEE_SYSTEM_PROMPT]) {
    assert.match(prompt, /stances に各 speaker の主張を1文ずつ書く/);
    assert.match(prompt, /speaker 0 本人のこと/);
    assert.match(prompt, /言ったことにして返さない/);
    assert.match(prompt, /台詞に出さない/);
  }
  for (const count of [2, 3]) {
    const avatars = Array.from({ length: count }, () => makeAvatar());
    assert.match(buildUserPrompt(avatars, "お題"), /"stances": \[/);
  }
});

test("指示文：正しさの議論ではなく、子どものケンカのような譲れない気持ちのぶつかり合いにする（1対1・乱戦とも）", () => {
  for (const prompt of [SYSTEM_PROMPT, MELEE_SYSTEM_PROMPT]) {
    assert.match(prompt, /正しさを決める議論ではない/);
    assert.match(prompt, /子どものケンカのような、感情のぶつかり合い/);
    assert.match(prompt, /理屈より気持ち/);
    assert.match(prompt, /ぐうの音も出なくさせる/);
    assert.match(prompt, /理屈としてではなく/);
    assert.doesNotMatch(prompt, /好き嫌いだけで言い合わない/);
  }
});

test("指示文：主眼は「論」ではなく「人」。詭弁・揚げ足取りを使い、周りに優勢をアピールする（1対1・乱戦とも）", () => {
  for (const prompt of [SYSTEM_PROMPT, MELEE_SYSTEM_PROMPT]) {
    assert.match(prompt, /論戦やディベートとはまったく違う/);
    assert.match(prompt, /主眼は「論」ではなく「人」/);
    assert.match(prompt, /「勝ったほうが正しい」/);
    assert.match(prompt, /詭弁や揚げ足取りも使う（ただし、相手が言っていないことを言ったことにはしない）/);
    assert.match(prompt, /周りに優勢をアピールする/);
    assert.match(prompt, /「自分の勝ち」と言い張るのはよい/);
    assert.doesNotMatch(prompt, /勝ち負けの宣言はしない/);
  }
});

test("指示文：「言い方強くない？」のような弱気な返しをやめ、禁止事項は守ったまま強い言葉で言い切る（1対1・乱戦とも）", () => {
  for (const prompt of [SYSTEM_PROMPT, MELEE_SYSTEM_PROMPT]) {
    assert.match(prompt, /弱気な返しはしない/);
    assert.match(prompt, /「言い方強くない？」/);
    assert.match(prompt, /語尾は言い切る/);
    assert.match(prompt, /「話にならない」/);
    assert.match(prompt, /差別・容姿や生まれへの悪口・下品な言葉・脅し・実在の人物への攻撃は、どんなに熱くなってもしない/);
    // 弱気に見える例は、もう入っていない
    assert.doesNotMatch(prompt, /なんでそんな言い方なの/);
    assert.doesNotMatch(prompt, /なんで責められてるの/);
    assert.doesNotMatch(prompt, /すねる：/);
  }
});
