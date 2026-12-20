// このファイルは何をするか：
// lib/regularRules.ts（今まで遊んだ人の分身を、掲示板の常連にする決まりごと）のテスト。
// 遊んだ人が増えるほど常連が増えるか、別々の部屋の人が選ばれるか、名前の付け方が正しいかを確かめる。

import assert from "node:assert/strict";
import { test } from "node:test";
import { MOCK_BOARD, threadResidents } from "../data/thread.ts";
import { popularityOf, popularityWeights, type Popularity } from "../lib/boardRules.ts";
import {
  MAX_REGULAR_NAME_LENGTH,
  MAX_REGULARS,
  REGULAR_STARTER_RATE,
  pickRegulars,
  pickStarter,
  regularCountFor,
  regularId,
  regularNote,
  toRegularResident,
  type RegularSource,
} from "../lib/regularRules.ts";
import { REGULAR_POST_RATE, buildContinuePrompt, buildThreadPrompt, regularPostTarget } from "../lib/threadRules.ts";
import type { Avatar } from "../types/index.ts";

/** テスト用の分身 */
function avatar(name: string, archetype = "理屈屋", type = "INTJ"): Avatar {
  return {
    name,
    type: `${archetype}タイプ`,
    stats: { logic: 5, provoke: 5, mental: 5, humor: 5 },
    tone: "冷静で、やや上から目線",
    profile: {
      type,
      scores: { EI: -3, SN: -3, TF: 3, JP: 3 },
      archetype,
      aggression: "普通",
      resilience: "普通",
      fightingStyle: [],
      weaknesses: [],
    },
  };
}

const source = (key: string, room: string, persona: string | null = null): RegularSource => ({
  key,
  room,
  avatar: avatar(`山田${key}`),
  persona,
});

/** いつも同じ並びになる「乱数」 */
function fixedRandom(seed = 1): () => number {
  let x = seed;
  return () => {
    x = (x * 16807) % 2147483647;
    return x / 2147483647;
  };
}

test("候補がいれば、1つのスレッドにできるだけ多く（上限 MAX_REGULARS 人）来る", () => {
  assert.equal(regularCountFor(0), 0);
  assert.equal(regularCountFor(1), 1);
  assert.equal(regularCountFor(3), 3);
  assert.equal(regularCountFor(4), MAX_REGULARS);
  assert.equal(regularCountFor(500), MAX_REGULARS);
});

test("スレ主は、常連がいればだいたい6割が常連。常連がいなければ決まった住人", () => {
  const random = fixedRandom(7);
  let regular = 0;
  for (let i = 0; i < 2000; i++) {
    const n = pickStarter(4, 3, random);
    assert.ok(n >= 0 && n < 7);
    if (n >= 4) regular++;
  }
  assert.ok(Math.abs(regular / 2000 - REGULAR_STARTER_RATE) < 0.05, `常連のスレ主の割合：${regular / 2000}`);
  for (let i = 0; i < 100; i++) assert.ok(pickStarter(4, 0, random) < 4);
});

test("同じ人は1回だけ選ばれ、なるべく別々の部屋の人が選ばれる", () => {
  // 部屋 A に 5 人、部屋 B・C・D に 1 人ずつ（同じ人 a1 が2回いる）
  const sources = [
    source("a1", "A"),
    source("a1", "A"),
    source("a2", "A"),
    source("a3", "A"),
    source("a4", "A"),
    source("a5", "A"),
    source("b1", "B"),
    source("c1", "C"),
    source("d1", "D"),
  ];
  for (let seed = 1; seed < 30; seed++) {
    const picked = pickRegulars(sources, fixedRandom(seed));
    assert.equal(picked.length, regularCountFor(8)); // 同じ人をまとめると 8 人
    const ids = picked.map((p) => p.resident.id);
    assert.equal(new Set(ids).size, ids.length, "同じ人が2回選ばれている");
    // 4 人選ぶとき、部屋は A・B・C・D の 4 つあるので、全員ちがう部屋になる
    const rooms = picked.map((p) => sources.find((s) => regularId(s.key) === p.resident.id)!.room);
    assert.equal(new Set(rooms).size, picked.length, `部屋がかぶっている：${rooms.join(",")}`);
  }
});

test("候補がいなければ、常連はいない", () => {
  assert.deepEqual(pickRegulars([]), []);
});

test("掲示板に出す名前は「（診断のときの名前）の分身」。ゲストはキャラの型で呼ぶ。ID は人ごとに固定", () => {
  const [picked] = pickRegulars([source("123456789", "A")]);
  assert.equal(picked.resident.name, "山田123456789の分身");
  assert.equal(picked.resident.type, "INTJ");
  const guest = toRegularResident({ key: "g", room: "A", avatar: avatar("ゲスト", "人情派", "ISFJ") });
  assert.equal(guest.name, "人情派の分身");
  const long = toRegularResident({ key: "l", room: "A", avatar: avatar("あ".repeat(40)) });
  assert.equal(long.name, `${"あ".repeat(MAX_REGULAR_NAME_LENGTH)}の分身`);
  assert.equal(picked.resident.id, regularId("123456789"));
  assert.equal(picked.resident.id.length, 8);
  assert.notEqual(regularId("123456789"), regularId("987654321"));
});

test("AI に伝える人柄には、キャラの型・口調・人物メモが入る", () => {
  const note = regularNote(source("x", "A", "ゲーム好きで夜型"));
  assert.ok(note.includes("理屈屋タイプ"));
  assert.ok(note.includes("冷静"));
  assert.ok(note.includes("ゲーム好きで夜型"));
  assert.ok(!regularNote(source("y", "A")).includes("人柄"), "人物メモが無い人には付けない");
});

test("常連が多いスレッドほど、盛り上がりやすい（なりやすさの合計はいつも 100）", () => {
  for (let k = 0; k <= MAX_REGULARS; k++) {
    const w = popularityWeights(k);
    assert.equal(w.dead + w.normal + w.hot + w.festival, 100);
    assert.ok(w.dead >= 0);
  }
  const count = (k: number) => {
    const c: Record<Popularity, number> = { dead: 0, normal: 0, hot: 0, festival: 0 };
    for (let i = 0; i < 4000; i++) c[popularityOf(`thread-${i}`, k)]++;
    return c;
  };
  const none = count(0);
  const four = count(4);
  assert.ok(four.dead < none.dead / 2, "常連が来ても過疎が減っていない");
  assert.ok(four.hot + four.festival > none.hot + none.festival, "常連が来ても盛り上がっていない");
  assert.equal(popularityOf("abc"), popularityOf("abc", 0)); // 常連のいない前のスレッドは、今まで通り
});

test("スレッドの住人は、決まった住人のあとに常連が続く", () => {
  const regular = { name: "理想家の分身", type: "ENFP", id: "AbCdEfGh" };
  assert.deepEqual(threadResidents({}), MOCK_BOARD.residents);
  const list = threadResidents({ regulars: [regular] });
  assert.equal(list.length, MOCK_BOARD.residents.length + 1);
  assert.deepEqual(list.at(-1), regular);
});

test("AI への指示文に、常連の印と人柄が入る", () => {
  const prompt = buildThreadPrompt(
    { residents: [{ name: "名無しの理屈屋", type: "INTJ" }, { name: "理想家の分身", type: "ENFP", note: "熱く語る。人柄：猫好き" }], existingTitles: [] },
    { count: 5, mood: "normal" },
  );
  assert.ok(prompt.includes("1: 理想家の分身（ENFP）【常連】熱く語る。人柄：猫好き"));
  assert.ok(prompt.includes("0: 名無しの理屈屋（INTJ）\n"));
});

test("常連に書いてもらうレスの件数：7割くらい。常連がいない・件数が少ないときは頼まない", () => {
  const fixed = { name: "名無しの理屈屋", type: "INTJ" };
  const regular = { name: "理想家の分身", type: "ENFP", note: "熱く語る" };
  assert.equal(REGULAR_POST_RATE, 0.7);
  assert.equal(regularPostTarget(20, [fixed, regular]), 14);
  assert.equal(regularPostTarget(10, [fixed, regular]), 7);
  assert.equal(regularPostTarget(6, [fixed, regular]), 4);
  assert.equal(regularPostTarget(3, [fixed, regular]), 0); // 過疎スレの数件は、AI にまかせる
  assert.equal(regularPostTarget(20, [fixed]), 0); // 常連がいない
});

test("AI への指示文に、常連のレスの件数が入る（スレを立てるとき・続きを書くとき）", () => {
  const fixed = { name: "名無しの理屈屋", type: "INTJ" };
  const regular = { name: "理想家の分身", type: "ENFP", note: "熱く語る" };
  const req = { residents: [fixed, regular], existingTitles: [] };
  assert.ok(buildThreadPrompt(req, { count: 20, mood: "hot" }).includes("- 常連のレス：20件のうち14件くらいは、常連（【常連】の人）が書く。残りの6件くらい"));
  assert.ok(!buildThreadPrompt(req, { count: 2, mood: "dead" }).includes("常連のレス："), "数件のスレでは頼まない");
  assert.ok(!buildThreadPrompt({ residents: [fixed], existingTitles: [] }, { count: 20, mood: "hot" }).includes("常連のレス："), "常連がいなければ頼まない");
  const posts = [{ author: 0, text: "スレ立て" }];
  assert.ok(buildContinuePrompt([fixed, regular], "スレ", posts, 10, "hot").includes("常連のレス：10件のうち7件くらいは"));
  assert.ok(!buildContinuePrompt([fixed], "スレ", posts, 10, "hot").includes("常連のレス："));
});
