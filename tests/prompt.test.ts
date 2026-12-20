// このファイルは何をするか：
// lib/prompt.ts（AI への指示文）が、人数に合った中身になっているかを確かめるテスト。
// 指示文に入っていない分身は、レスバに出てこなくなるので、全員が入っていることを確かめる。
// 思想を強くするための「信念」「折れ方」と、主張を曲げないルールが入っていることも確かめる。
// 感情的な、どろどろした言い合いにするルールと、それでも禁止していることが入っていることも確かめる。
// 全員の目的が「相手を論破すること」になっていることも確かめる。
// 正しさの議論ではなく、子どものケンカのような気持ちのぶつかり合いになっていることも確かめる。
// 機微：同じタイプでも、軸の強さ・煽り方・打たれ方の度合いで、指示文が変わることも確かめる。
// キャラ：16タイプそれぞれの話し方のくせと口ぐせが、指示文に入ることも確かめる。

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Avatar } from "../types/index.ts";
import {
  MELEE_SYSTEM_PROMPT,
  SYSTEM_PROMPT,
  beliefOf,
  buildUserPrompt,
  degreeOf,
  mentalStyleOf,
  provokeStyleOf,
  stanceOf,
  systemPromptFor,
  temperamentOf,
} from "../lib/prompt.ts";
import { answersToAvatar } from "../lib/diagnosis.ts";
import { CHARACTERS } from "../data/characters.ts";
import { questions } from "../data/questions.ts";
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

test("信念：2つ目の軸が弱いときは、1つ目と同じ強さで言い張らせない", () => {
  const base = makeAvatar().profile;
  // T（+9）だけが強く、2つ目（N -3）は弱い
  assert.match(beliefOf({ ...base, scores: { EI: 1, SN: -3, TF: 9, JP: 1 } }), /気持ちは理由にならない。（こちらは、そこまで強くない）目の前の事実より/);
  // 2つ目も強い（N -5）ときは、ただし書きを付けない
  assert.doesNotMatch(beliefOf({ ...base, scores: { EI: 1, SN: -5, TF: 9, JP: 1 } }), /そこまで強くない/);
});

test("機微：軸の強さは、スコアの大きさで5段階になる", () => {
  assert.deepEqual(
    [9, -7, 5, -3, 1].map(degreeOf),
    ["極端", "とても強い", "はっきり", "やや", "わずか"],
  );
});

test("機微：気質は4つの軸を強い順に並べ、「わずか」の軸には反対側の面も書く", () => {
  const base = makeAvatar().profile;
  const lines = temperamentOf({ ...base, scores: { EI: 1, SN: -7, TF: 9, JP: -3 } });
  assert.equal(lines.length, 4);
  assert.match(lines[0], /^論理（T）・極端: 論理で詰める/);
  assert.match(lines[1], /^直感（N）・とても強い: 視点をずらす/);
  assert.match(lines[2], /^臨機応変（P）・やや: 話をそらす/);
  assert.match(lines[3], /^外向（E）・わずか: 手数で押す.*反対の「一撃で刺す」面も同じくらい出る/);
  assert.ok(lines.slice(0, 3).every((line) => !line.includes("反対の")), "「わずか」ではない軸に、反対側の面が書かれています");
});

test("機微：同じタイプ（4文字が同じ）でも、スコアの強さが違えば気質の文が変わる", () => {
  const base = makeAvatar().profile;
  const strong = temperamentOf({ ...base, scores: { EI: 9, SN: -9, TF: 9, JP: 9 } }).join("\n");
  const mild = temperamentOf({ ...base, scores: { EI: 1, SN: -3, TF: 1, JP: 3 } }).join("\n");
  assert.notEqual(strong, mild);
});

test("機微：煽り方・打たれ方は、ステータスの数字ごとに7段階で変わる", () => {
  const provoke = [1, 3, 4, 5, 6, 7, 9].map(provokeStyleOf);
  const mental = [1, 3, 4, 5, 6, 7, 9].map(mentalStyleOf);
  assert.equal(new Set(provoke).size, 7);
  assert.equal(new Set(mental).size, 7);
  // 打たれ弱くても、言い返すのはやめない（逃げて終わる人にしない）
  assert.match(mentalStyleOf(1), /主張は捨てず/);
  assert.match(mentalStyleOf(3), /言い返すのはやめない/);
});

test("指示文：各分身の気質・煽り方・打たれ方が入り、強さのとおりに出すルールがある（1対1・乱戦とも）", () => {
  for (const count of [2, 3]) {
    const prompt = buildUserPrompt(avatarsOf(count), "お題");
    assert.equal(prompt.match(/気質（強い順）:/g)?.length, count);
    assert.equal(prompt.match(/煽り方: /g)?.length, count);
    assert.equal(prompt.match(/打たれ方: /g)?.length, count);
  }
  for (const prompt of [SYSTEM_PROMPT, MELEE_SYSTEM_PROMPT]) {
    assert.match(prompt, /同じタイプでも強さが違えば別人に聞こえるようにする/);
    assert.match(prompt, /全員を同じ強さで煽らせない/);
  }
});

test("指示文：診断から作った口調は、機微と重なる部分（3段階の攻撃性・得意な戦い方）を外す。手で書いた口調はそのまま", () => {
  const answers = questions.map((q) => 3 * q.direction); // 全部の軸が極端、挑発的、鉄メンタル
  const diagnosed = answersToAvatar("診断した人", answers, questions);
  const custom = { ...diagnosed, name: "手書きの人", tone: "関西弁でノリがいい" };
  const prompt = buildUserPrompt([diagnosed, custom], "お題");
  const [first, second] = prompt.split("speaker 1: ");
  assert.doesNotMatch(first, /得意な戦い方：|攻撃性は/);
  assert.match(first, /口調: 現実派：ドライで、データ重視。弱点：/);
  assert.match(first, /外向（E）・極端/);
  assert.match(second, /口調: 関西弁でノリがいい\n/);
});

test("指示文：ステータスが診断結果と食い違う分身には、煽り方・打たれ方を付けない", () => {
  // 攻撃性は「普通」なのに煽り力が 9、打たれ強さは「普通」なのにメンタルが 1（手で作った分身など）
  const odd = makeAvatar({ provoke: 9, mental: 1 });
  const prompt = buildUserPrompt([odd, makeAvatar()], "お題");
  assert.equal(prompt.match(/煽り方: /g)?.length, 1);
  assert.equal(prompt.match(/打たれ方: /g)?.length, 1);
});

/** そのタイプ（例："INTJ"）になる回答を作る。strength は 1問あたりの強さ（3 = とても、1 = やや） */
function answersFor(type: string, strength: 1 | 3 = 3): number[] {
  const want: Record<string, number> = { EI: type[0] === "E" ? 1 : -1, SN: type[1] === "S" ? 1 : -1, TF: type[2] === "T" ? 1 : -1, JP: type[3] === "J" ? 1 : -1 };
  return questions.map((q) => (want[q.target] ?? 1) * strength * q.direction);
}

test("キャラ：16タイプすべてで、そのタイプのキャラの話し方と口ぐせが指示文に入る", () => {
  const lines = new Set<string>();
  for (const character of CHARACTERS) {
    const avatar = answersToAvatar("だれか", answersFor(character.type), questions);
    assert.equal(avatar.profile.type, character.type);
    const prompt = buildUserPrompt([avatar, makeAvatar()], "お題");
    assert.ok(prompt.includes(`キャラ: ${character.name}。${character.battle}`), `${character.type} のキャラが指示文にありません`);
    assert.ok(prompt.includes(`口ぐせ: 「${character.catchphrase}」`), `${character.type} の口ぐせが指示文にありません`);
    lines.add(character.battle);
  }
  assert.equal(lines.size, 16, "話し方が同じキャラがいます");
});

test("キャラ：手で書いた口調の分身には付けない。口ぐせは全体で多くて1回（1対1・乱戦とも）", () => {
  const custom = { ...answersToAvatar("手書きの人", answersFor("ENTP"), questions), tone: "関西弁でノリがいい" };
  assert.doesNotMatch(buildUserPrompt([custom, makeAvatar()], "お題"), /キャラ: |口ぐせ: /);
  for (const prompt of [SYSTEM_PROMPT, MELEE_SYSTEM_PROMPT]) {
    assert.match(prompt, /同じ型（理屈屋など）どうしでも別人に聞こえるようにする/);
    assert.match(prompt, /「口ぐせ」は、レスバ全体で多くて1回/);
  }
});

test("指示文：分身どうしは相手の設定を知らない。同じ形の返しを2回続けない（1対1・乱戦とも）", () => {
  for (const prompt of [SYSTEM_PROMPT, MELEE_SYSTEM_PROMPT]) {
    assert.match(prompt, /分身どうしは、相手の設定を知らない/);
    assert.match(prompt, /相手が台詞で実際に言ったことだけ/);
    assert.match(prompt, /同じ言い出し・同じ形の返しを2回続けない/);
    assert.match(prompt, /口ぐせと同じ形の言い回しを、ほかの発言でくり返さない/);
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
