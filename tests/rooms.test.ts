// このファイルは何をするか：
// lib/roomRules.ts（部屋のルール）が正しく動くかを確かめるテスト。
// 部屋コードの形、送られてきた分身のチェック、「バトルを始められるか」の判定を見る。

import assert from "node:assert/strict";
import { test } from "node:test";
import {
  MAX_PAST_PEOPLE,
  MAX_PLAYERS,
  ROOM_CODE_LENGTH,
  canStart,
  generateRoomCode,
  listPastPeople,
  normalizeRoomCode,
  parseAvatar,
  pickFighters,
  searchPastPeople,
  type Participant,
  type PastPerson,
  type PastRecord,
  type Room,
} from "../lib/roomRules.ts";
import { questions } from "../data/questions.ts";
import { answersToAvatar } from "../lib/diagnosis.ts";
import { makeAvatar } from "./helpers.ts";

const makeParticipants = (count: number): Participant[] =>
  Array.from({ length: count }, (_, i) => ({ id: `p${i}`, avatar: { ...makeAvatar(), name: `プレイヤー${i + 1}` }, joinedAt: i, user: null, past: false }));

const makeRoom = (count: number, status: Room["status"] = "waiting"): Room => ({
  code: "ABCD",
  status,
  maxPlayers: MAX_PLAYERS,
  participants: makeParticipants(count),
  diagnosing: [],
});

// ===== 部屋コード =====

test("部屋コード：決まった文字数で、読み間違えやすい文字（0 O 1 I）を含まない", () => {
  for (let i = 0; i < 200; i++) {
    const code = generateRoomCode();
    assert.equal(code.length, ROOM_CODE_LENGTH);
    assert.match(code, /^[A-HJ-NP-Z2-9]+$/, `部屋コード「${code}」に使えない文字があります`);
  }
});

test("部屋コード：作ったコードは、そのまま正しいコードとして通る", () => {
  const code = generateRoomCode();
  assert.equal(normalizeRoomCode(code), code);
});

test("部屋コード：小文字や前後の空白があっても、大文字にそろえて通す", () => {
  assert.equal(normalizeRoomCode(" k7qm "), "K7QM");
});

test("部屋コード：文字数が違う・使えない文字がある・文字列でないものは通さない", () => {
  assert.equal(normalizeRoomCode("ABC"), null);
  assert.equal(normalizeRoomCode("ABCDE"), null);
  assert.equal(normalizeRoomCode("AB0D"), null); // 0 は使えない
  assert.equal(normalizeRoomCode("AB-D"), null);
  assert.equal(normalizeRoomCode(1234), null);
  assert.equal(normalizeRoomCode(undefined), null);
});

// ===== 送られてきた分身のチェック =====

test("分身のチェック：正しい分身はそのまま通る（名前の前後の空白は消える）", () => {
  const avatar = makeAvatar({ logic: 8 });
  assert.deepEqual(parseAvatar({ ...avatar, name: "  たろう  " }), { ...avatar, name: "たろう" });
});

test("分身のチェック：余計な項目は取り除かれる", () => {
  const parsed = parseAvatar({ ...makeAvatar(), isAdmin: true });
  assert.ok(parsed && !("isAdmin" in parsed));
});

test("分身のチェック：名前が空・長すぎる分身は通さない", () => {
  assert.equal(parseAvatar({ ...makeAvatar(), name: "   " }), null);
  assert.equal(parseAvatar({ ...makeAvatar(), name: "あ".repeat(21) }), null);
});

test("分身のチェック：口調（tone）が長すぎる分身は通さない", () => {
  assert.equal(parseAvatar({ ...makeAvatar(), tone: "あ".repeat(301) }), null);
});

test("分身のチェック：診断が作った分身は、どの回答でも通る", () => {
  // 全部同じ回答の4通りと、交互に答えたパターンを試す
  const patterns = [3, 1, -1, -3].map((value) => questions.map(() => value));
  patterns.push(questions.map((_, i) => (i % 2 === 0 ? 3 : -3)));
  patterns.push(questions.map((_, i) => (i % 2 === 0 ? -3 : 3)));
  for (const answers of patterns) {
    const avatar = answersToAvatar("たろう", answers, questions);
    assert.deepEqual(parseAvatar(avatar), avatar, "診断の結果が部屋に送れません。lib/roomRules.ts の上限（文字数など）を確認してください");
  }
});

test("分身のチェック：診断結果（profile）がない・形がおかしい分身は通さない", () => {
  const base = makeAvatar();
  const { profile, ...withoutProfile } = base;
  assert.equal(parseAvatar(withoutProfile), null);
  assert.equal(parseAvatar({ ...base, profile: { ...profile, scores: { EI: 1, SN: 1, TF: 1 } } }), null); // JP がない
  assert.equal(parseAvatar({ ...base, profile: { ...profile, scores: { ...profile.scores, EI: "1" } } }), null);
  assert.equal(parseAvatar({ ...base, profile: { ...profile, archetype: "あ".repeat(31) } }), null);
  assert.equal(parseAvatar({ ...base, profile: { ...profile, weaknesses: "弱点" } }), null); // リストではない
  assert.equal(parseAvatar({ ...base, profile: { ...profile, fightingStyle: Array(9).fill("攻める") } }), null); // 多すぎる
});

test("分身のチェック：ステータスが 1〜10 の整数でない分身は通さない", () => {
  const base = makeAvatar();
  assert.equal(parseAvatar({ ...base, stats: { ...base.stats, logic: 0 } }), null);
  assert.equal(parseAvatar({ ...base, stats: { ...base.stats, logic: 11 } }), null);
  assert.equal(parseAvatar({ ...base, stats: { ...base.stats, logic: 5.5 } }), null);
  assert.equal(parseAvatar({ ...base, stats: { ...base.stats, logic: "5" } }), null);
  assert.equal(parseAvatar({ ...base, stats: { logic: 5, provoke: 5, mental: 5 } }), null); // humor がない
});

test("分身のチェック：分身の形をしていないものは通さない", () => {
  assert.equal(parseAvatar(null), null);
  assert.equal(parseAvatar("たろう"), null);
  assert.equal(parseAvatar({}), null);
});

// ===== バトルを始められるか =====

test("開始：2人以上いて、待機中なら始められる", () => {
  assert.equal(canStart(makeRoom(0)), false);
  assert.equal(canStart(makeRoom(1)), false);
  assert.equal(canStart(makeRoom(2)), true);
  assert.equal(canStart(makeRoom(4)), true);
});

test("開始：もう始まっている部屋は、始められない", () => {
  assert.equal(canStart(makeRoom(2, "started")), false);
});

test("対戦する分身：部屋にいる全員が、参加した順に選ばれる。2人未満なら null", () => {
  assert.equal(pickFighters(makeParticipants(1)), null);
  assert.deepEqual(pickFighters(makeParticipants(2))?.map((a) => a.name), ["プレイヤー1", "プレイヤー2"]);
  assert.deepEqual(pickFighters(makeParticipants(3))?.map((a) => a.name), ["プレイヤー1", "プレイヤー2", "プレイヤー3"]);
  assert.deepEqual(pickFighters(makeParticipants(4))?.map((a) => a.name), ["プレイヤー1", "プレイヤー2", "プレイヤー3", "プレイヤー4"]);
});

test("対戦する分身：Discord で参加した人の分身には、Discord のアイコンが付く", () => {
  const [first, second] = makeParticipants(2);
  const icon = "https://cdn.discordapp.com/avatars/123/abc.png?size=128";
  const fighters = pickFighters([{ ...first, user: { name: "たろう", iconUrl: icon } }, second]);
  assert.equal(fighters?.[0].iconUrl, icon);
  assert.ok(fighters && !("iconUrl" in fighters[1]), "ログインなしの人には、アイコンを付けない");
});

test("対戦する分身：アイコンを付けても、開始のときに付いた人物メモ（persona）は消えない", () => {
  const [first, second] = makeParticipants(2);
  const icon = "https://cdn.discordapp.com/avatars/123/abc.png?size=128";
  const withPersona = { ...first, avatar: { ...first.avatar, persona: "興味：対戦ゲーム" }, user: { name: "たろう", iconUrl: icon } };
  const fighters = pickFighters([withPersona, second]);
  assert.equal(fighters?.[0].persona, "興味：対戦ゲーム");
  assert.equal(fighters?.[0].iconUrl, icon);
});

test("対戦する分身：Discord 以外の場所の画像は、アイコンとして付けない", () => {
  const [first, second] = makeParticipants(2);
  const fighters = pickFighters([{ ...first, user: { name: "たろう", iconUrl: "https://example.com/a.png" } }, second]);
  assert.ok(fighters && !("iconUrl" in fighters[0]));
});

test("分身のチェック：スマホから送られた分身のアイコンは捨てる（なりすまし防止）", () => {
  const parsed = parseAvatar({ ...makeAvatar(), iconUrl: "https://cdn.discordapp.com/avatars/999/x.png" });
  assert.ok(parsed && !("iconUrl" in parsed));
});

// ===== 前に診断した人 =====

const makeRecord = (id: string, discordId: string, joinedAt: number): PastRecord => ({
  id,
  discordId,
  avatar: makeAvatar(),
  user: { name: `${discordId}さん`, iconUrl: `https://cdn.discordapp.com/avatars/${discordId}/a.png` },
  joinedAt,
});

test("前に診断した人：新しい順に並び、名前・アイコン・タイプが入る", () => {
  const people = listPastPeople([makeRecord("old", "u1", 100), makeRecord("new", "u2", 200)], []);
  assert.deepEqual(
    people.map((p) => p.id),
    ["new", "old"],
  );
  assert.deepEqual(people[0], {
    id: "new",
    name: "u2さん",
    iconUrl: "https://cdn.discordapp.com/avatars/u2/a.png",
    type: "INTJ",
    archetype: "理屈屋",
    joinedAt: 200,
  });
});

test("前に診断した人：同じ人が何回も診断していたら、いちばん新しい結果だけを出す", () => {
  const people = listPastPeople([makeRecord("first", "u1", 100), makeRecord("third", "u1", 300), makeRecord("second", "u1", 200)], []);
  assert.deepEqual(
    people.map((p) => p.id),
    ["third"],
  );
});

test("前に診断した人：もうこの部屋にいる人は出さない", () => {
  const people = listPastPeople([makeRecord("a", "u1", 100), makeRecord("b", "u2", 200)], ["u2"]);
  assert.deepEqual(
    people.map((p) => p.id),
    ["a"],
  );
});

test("前に診断した人：人数が多くても、上限までしか出さない", () => {
  const records = Array.from({ length: MAX_PAST_PEOPLE + 10 }, (_, i) => makeRecord(`r${i}`, `u${i}`, i));
  const people = listPastPeople(records, []);
  assert.equal(people.length, MAX_PAST_PEOPLE);
  assert.equal(people[0].id, `r${MAX_PAST_PEOPLE + 9}`); // いちばん新しい人が先頭
});

// ===== 前に診断した人をさがす =====

const makePerson = (name: string, type: string, archetype: string): PastPerson => ({ id: name, name, iconUrl: "", type, archetype, joinedAt: 0 });
const searchPeople = [
  makePerson("しおみず", "ENTP", "理屈屋"),
  makePerson("ケトロン", "ISFJ", "人情派"),
  makePerson("Taro＠A班", "ENTP", "理屈屋"),
];
const namesOf = (people: PastPerson[]) => people.map((p) => p.name);

test("さがす：何も入れていなければ、全員が出る", () => {
  assert.deepEqual(namesOf(searchPastPeople(searchPeople, "")), ["しおみず", "ケトロン", "Taro＠A班"]);
  assert.deepEqual(namesOf(searchPastPeople(searchPeople, "   ")), ["しおみず", "ケトロン", "Taro＠A班"]);
});

test("さがす：名前の一部で見つかる", () => {
  assert.deepEqual(namesOf(searchPastPeople(searchPeople, "おみ")), ["しおみず"]);
  assert.deepEqual(namesOf(searchPastPeople(searchPeople, "いない人")), []);
});

test("さがす：大文字と小文字、全角と半角、カタカナとひらがなを区別しない", () => {
  assert.deepEqual(namesOf(searchPastPeople(searchPeople, "taro")), ["Taro＠A班"]);
  assert.deepEqual(namesOf(searchPastPeople(searchPeople, "ＴＡＲＯ")), ["Taro＠A班"]);
  assert.deepEqual(namesOf(searchPastPeople(searchPeople, "@a班")), ["Taro＠A班"]);
  assert.deepEqual(namesOf(searchPastPeople(searchPeople, "けとろん")), ["ケトロン"]);
  assert.deepEqual(namesOf(searchPastPeople(searchPeople, "シオミズ")), ["しおみず"]);
});

test("さがす：タイプやキャラの型でも見つかる。2つ以上の言葉は、全部に当てはまる人だけ", () => {
  assert.deepEqual(namesOf(searchPastPeople(searchPeople, "entp")), ["しおみず", "Taro＠A班"]);
  assert.deepEqual(namesOf(searchPastPeople(searchPeople, "人情")), ["ケトロン"]);
  assert.deepEqual(namesOf(searchPastPeople(searchPeople, "entp　taro")), ["Taro＠A班"]); // 全角の空白でも区切れる
});

test("さがす：キャラの名前（待機画面に出ている名前）でも見つかる", () => {
  assert.deepEqual(namesOf(searchPastPeople(searchPeople, "屁理屈")), ["しおみず", "Taro＠A班"]); // ENTP = 屁理屈ジャグラー
  assert.deepEqual(namesOf(searchPastPeople(searchPeople, "気配り")), ["ケトロン"]); // ISFJ = こっそり気配り番
});
