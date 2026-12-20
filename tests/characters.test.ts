// このファイルは何をするか：
// 診断のタイプごとのキャラ（data/characters.ts）が、16タイプすべてそろっているかを確かめるテスト。
// キャラを足したり名前を変えたりしたら `npm test` を実行する。

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { CHARACTERS, GROUP_COLORS, characterOf } from "../data/characters.ts";
import { ARCHETYPES, AXIS_RULES } from "../lib/diagnosis.ts";

/** 診断で出る16タイプ（E/I × S/N × T/F × J/P） */
const ALL_TYPES = AXIS_RULES.EI.letters.flatMap((ei) =>
  AXIS_RULES.SN.letters.flatMap((sn) =>
    AXIS_RULES.TF.letters.flatMap((tf) => AXIS_RULES.JP.letters.map((jp) => `${ei}${sn}${tf}${jp}`)),
  ),
);

test("16タイプすべてに、キャラが1人ずつある", () => {
  assert.equal(ALL_TYPES.length, 16);
  assert.equal(CHARACTERS.length, 16);
  for (const type of ALL_TYPES) assert.ok(characterOf(type), `${type} のキャラがない`);
  assert.equal(new Set(CHARACTERS.map((c) => c.type)).size, 16, "同じタイプが2回出てくる");
});

test("キャラの型は、診断の型（S/N × T/F）と合っている", () => {
  for (const character of CHARACTERS) {
    const key = character.type[1] + character.type[2]; // 例："INTJ" → "NT"
    assert.equal(character.group, ARCHETYPES[key].name, `${character.type} の型がずれている`);
    assert.ok(GROUP_COLORS[character.group], `${character.group} の色がない`);
  }
});

test("名前はかぶらない。名前・口ぐせ・見た目は空でない", () => {
  assert.equal(new Set(CHARACTERS.map((c) => c.name)).size, 16, "同じ名前のキャラがいる");
  for (const character of CHARACTERS) {
    assert.ok(character.name.trim() && character.catchphrase.trim() && character.look.trim() && character.battle.trim(), `${character.type} に空の項目がある`);
  }
});

test("イラストの場所は /characters/タイプ（小文字）.png", () => {
  for (const character of CHARACTERS) assert.equal(character.image, `/characters/${character.type.toLowerCase()}.png`);
});

test("イラスト：16枚とも public/ にあり、正方形の PNG", () => {
  for (const character of CHARACTERS) {
    const file = readFileSync(new URL(`../public${character.image}`, import.meta.url));
    assert.equal(file.subarray(1, 4).toString(), "PNG", `${character.image} が PNG ではない`);
    assert.equal(file.readUInt32BE(16), file.readUInt32BE(20), `${character.image} が正方形ではない`); // PNG の幅と高さ
  }
});

test("タイプの探し方：小文字や前後の空白でも見つかる。変なタイプは undefined", () => {
  assert.equal(characterOf("intj")?.name, "詰め将棋の軍師");
  assert.equal(characterOf(" ESFP ")?.name, "盛り上げ隊長");
  assert.equal(characterOf("XXXX"), undefined);
  assert.equal(characterOf(""), undefined);
});
