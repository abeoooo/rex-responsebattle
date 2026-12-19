// このファイルは何をするか：
// バトル画面の見た目を確認するためのページ（/battle/demo）。
// 診断をしなくても、見本の分身をセットして、すぐにバトル画面（/battle）へ進む。
// ふつうは2体（1対1）。/battle/demo?players=3 や ?players=4 で開くと、3〜4体の乱戦になる。
// スマホから部屋に分身を送る仕組みができるまでの、開発用の近道。

"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import Screen from "@/components/Screen";
import { useGame } from "@/context/GameContext";
import type { Avatar } from "@/types";

// 見本の分身（先頭から、指定した人数ぶん使う）
const DEMO_AVATARS: Avatar[] = [
  {
    name: "たろう",
    type: "理屈屋タイプ",
    tone: "冷静で理屈っぽい敬語。相手の矛盾をすぐ指摘する",
    stats: { logic: 8, provoke: 4, mental: 6, humor: 3 },
    profile: {
      type: "INTJ",
      scores: { EI: -5, SN: 4, TF: 7, JP: 3 },
      archetype: "理屈屋",
      aggression: "普通",
      resilience: "鉄メンタル",
      fightingStyle: ["論理で詰める"],
      weaknesses: ["ノリについていけない"],
    },
  },
  {
    name: "はなこ",
    type: "お笑いタイプ",
    tone: "関西弁でノリがいい。ツッコミとボケで笑いを取りにいく",
    stats: { logic: 4, provoke: 7, mental: 5, humor: 9 },
    profile: {
      type: "ENFP",
      scores: { EI: 6, SN: 5, TF: -4, JP: -6 },
      archetype: "お調子者",
      aggression: "挑発的",
      resilience: "普通",
      fightingStyle: ["笑いで流れを奪う"],
      weaknesses: ["理詰めに弱い"],
    },
  },
  {
    name: "じろう",
    type: "仕切り屋タイプ",
    tone: "はきはきした体育会系。結論を急かし、正論で押し切る",
    stats: { logic: 6, provoke: 6, mental: 7, humor: 4 },
    profile: {
      type: "ESTJ",
      scores: { EI: 5, SN: -6, TF: 5, JP: 7 },
      archetype: "仕切り屋",
      aggression: "挑発的",
      resilience: "鉄メンタル",
      fightingStyle: ["結論を急かす"],
      weaknesses: ["想定外の話に弱い"],
    },
  },
  {
    name: "さくら",
    type: "やさしい皮肉屋タイプ",
    tone: "ふんわりした話し方で、さらっと毒を混ぜる",
    stats: { logic: 5, provoke: 6, mental: 4, humor: 7 },
    profile: {
      type: "INFP",
      scores: { EI: -6, SN: 5, TF: -7, JP: -3 },
      archetype: "夢見る詩人",
      aggression: "穏やか",
      resilience: "繊細",
      fightingStyle: ["やさしく刺す"],
      weaknesses: ["強く言われると引く"],
    },
  },
];

/** URL の ?players= から人数を読む（2〜4。なければ 2） */
function playersFromUrl(): number {
  const n = Number(new URLSearchParams(window.location.search).get("players"));
  return Number.isInteger(n) && n >= 2 && n <= DEMO_AVATARS.length ? n : 2;
}

export default function BattleDemoPage() {
  const router = useRouter();
  const { loaded, setAvatars, setBattle, setOpening } = useGame();
  const done = useRef(false); // 1回だけ実行するための印

  useEffect(() => {
    if (!loaded || done.current) return;
    done.current = true;
    setBattle(null); // 前のバトル結果を消して、新しくレスバを作らせる
    setOpening(null); // 前の1レス目も消す（投稿するまでレスバは始まらない）
    setAvatars(DEMO_AVATARS.slice(0, playersFromUrl()));
    router.replace("/battle?demo=1"); // demo=1 … 見本なので、ほかの人のタイムラインに流さない
  }, [loaded, setAvatars, setBattle, setOpening, router]);

  return (
    <div className="min-h-dvh bg-black text-white">
      <Screen>
        <p className="text-center text-zinc-400">見本の分身でバトルを準備中…</p>
      </Screen>
    </div>
  );
}
