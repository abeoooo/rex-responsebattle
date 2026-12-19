// このファイルは何をするか：
// 診断の結果画面（/result）。自分の性格タイプ（4文字）・タイプの説明・4つの軸のスコアをカードで表示する。
//
// ※ レスバ（口論バトル）のことは、会場の画面でバトルが始まるまで内緒にする。
//   なので、この画面は「ただの MBTI 風の性格診断の結果」に見せる。
//   レスバ用の情報（戦い方・弱点・攻撃性・打たれ強さ）は、ここでは表示しない。
//   データ（myAvatar.profile）には入っているので、会場の画面ではそのまま使える。
// 診断はやり直さない前提なので、「もう一度診断する」ボタンは置かない。

"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import Header from "@/components/Header";
import Screen from "@/components/Screen";
import { useGame } from "@/context/GameContext";
import { AXIS_KEYS, AXIS_RULES, MAX_AXIS_SCORE, archetypeOf, strengthOf, type AxisKey } from "@/lib/diagnosis";
import type { Avatar } from "@/types";

// カードの色（飾りの丸・スコアのバー）
const COLORS = { circleA: "bg-sky-500", circleB: "bg-violet-500", bar: "bg-sky-400" };

/** 軸の左右の意味（バーの両端に出す） */
const AXIS_WORDS: Record<AxisKey, [string, string]> = {
  EI: ["外向", "内向"],
  SN: ["現実", "直感"],
  TF: ["論理", "感情"],
  JP: ["計画", "柔軟"],
};

export default function ResultPage() {
  const router = useRouter();
  const { myAvatar, loaded } = useGame();

  // 診断結果がない（直接URLを開いた・古いデータが残っている等）ならトップへ戻す
  const ready = !!myAvatar?.profile;
  useEffect(() => {
    if (loaded && !ready) router.replace("/");
  }, [loaded, ready, router]);

  if (!myAvatar || !ready) return null;

  return (
    <div className="min-h-dvh bg-black text-white">
      <Screen>
        <Header />
        <div className="space-y-1">
          <h1 className="text-2xl font-black">診断結果</h1>
          <p className="text-sm text-zinc-500">あなたの性格タイプがわかりました。</p>
        </div>
        <ResultCard avatar={myAvatar} colors={COLORS} />
        {/* 会場の画面へ結果を送る仕組み（QRコードなど）は、バックエンド担当があとでここに入れる */}
        <div className="flex items-center gap-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
          {/* 点滅する丸：まだ続きがあることを伝える */}
          <span className="relative flex size-3 shrink-0">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-sky-400 opacity-75" />
            <span className="relative inline-flex size-3 rounded-full bg-sky-400" />
          </span>
          <div>
            <p className="font-bold">この画面のままお待ちください</p>
            <p className="text-sm text-zinc-500">画面を閉じないでください。</p>
          </div>
        </div>
        {/* mt-auto：注意書きを画面のいちばん下に寄せる */}
        <p className="mt-auto text-center text-xs leading-relaxed text-zinc-600">
          ※この診断は MBTI をもとにした遊び用の簡易版です。正式な MBTI ではありません。
        </p>
      </Screen>
    </div>
  );
}

function ResultCard({ avatar, colors }: { avatar: Avatar; colors: typeof COLORS }) {
  const p = avatar.profile;
  const archetype = archetypeOf(p.scores);

  return (
    <div className="overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900">
      {/* 上半分：丸を重ねた飾りと、大きなタイプ（4文字） */}
      <div className="relative flex h-44 flex-col items-center justify-center overflow-hidden">
        <div className={`absolute -top-16 -left-10 size-48 rounded-full ${colors.circleA}`} />
        <div className={`absolute -right-12 -bottom-20 size-44 rounded-full ${colors.circleB}`} />
        <p className="relative text-6xl font-black tracking-wider drop-shadow-lg">{p.type}</p>
        <p className="relative mt-1 text-xl font-black drop-shadow-lg">{p.archetype}</p>
      </div>

      {/* 下半分：タイプの説明と、4つの軸のスコア */}
      <div className="space-y-5 p-4">
        <div>
          <p className="text-lg font-bold">{avatar.name} さんのタイプ</p>
          <p className="text-sm text-zinc-400">
            {p.archetype}：{archetype.description}
          </p>
        </div>

        {/* 各軸のスコア（-9〜+9）。真ん中から、寄っている側にバーが伸びる */}
        <ul className="space-y-3">
          {AXIS_KEYS.map((axis) => (
            <AxisBar key={axis} axis={axis} score={p.scores[axis]} barColor={colors.bar} />
          ))}
        </ul>
      </div>
    </div>
  );
}

/** 1つの軸のスコアバー。例：E ━━━━┃━━ I */
function AxisBar({ axis, score, barColor }: { axis: AxisKey; score: number; barColor: string }) {
  const [left, right] = AXIS_RULES[axis].letters;
  const [leftWord, rightWord] = AXIS_WORDS[axis];
  const width = (Math.abs(score) / MAX_AXIS_SCORE) * 50; // バーの長さ（%）。|スコア| = 9 で半分の幅いっぱい
  const label = `${score > 0 ? left : right}・${strengthOf(score)}`;

  return (
    <li className="space-y-1">
      <div className="flex justify-between text-xs text-zinc-500">
        <span className={score > 0 ? "font-bold text-white" : ""}>
          {left} {leftWord}
        </span>
        <span className="text-zinc-400">{label}</span>
        <span className={score < 0 ? "font-bold text-white" : ""}>
          {rightWord} {right}
        </span>
      </div>
      <div className="relative h-2 rounded-full bg-zinc-800">
        {/* プラスなら左（E/S/T/J）へ、マイナスなら右（I/N/F/P）へ伸ばす */}
        <div
          className={`absolute inset-y-0 rounded-full ${barColor}`}
          style={score > 0 ? { right: "50%", width: `${width}%` } : { left: "50%", width: `${width}%` }}
        />
        <div className="absolute inset-y-[-2px] left-1/2 w-px bg-zinc-500" />
      </div>
    </li>
  );
}
