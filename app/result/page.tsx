// このファイルは何をするか：
// 分身の紹介画面（/result）。2体の分身の「キャラシート」をカードで表示する。
// キャラシート：タイプ（4文字）・各軸のスコア・キャラの型・攻撃性・打たれ強さ・戦い方・弱点。
// 「バトル開始」でバトル画面（/battle）へ、「もう一度診断する」で診断画面（/diagnosis）へ進む。

"use client";

import { useEffect, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import Screen from "@/components/Screen";
import { useGame } from "@/context/GameContext";
import {
  AGGRESSION_DESCRIPTIONS,
  AXIS_KEYS,
  AXIS_RULES,
  MAX_AXIS_SCORE,
  RESILIENCE_DESCRIPTIONS,
  archetypeOf,
  axisDetails,
  strengthOf,
  type AxisKey,
} from "@/lib/diagnosis";
import type { Avatar } from "@/types";

// プレイヤーごとの色（カードの丸とスコアのバー）
const COLORS = [
  { circleA: "bg-rose-500", circleB: "bg-violet-500", bar: "bg-rose-400", text: "text-rose-400" }, // プレイヤー1
  { circleA: "bg-sky-500", circleB: "bg-violet-500", bar: "bg-sky-400", text: "text-sky-400" }, // プレイヤー2
];

/** 軸の左右の意味（バーの両端に出す） */
const AXIS_WORDS: Record<AxisKey, [string, string]> = {
  EI: ["外向", "内向"],
  SN: ["現実", "直感"],
  TF: ["論理", "感情"],
  JP: ["計画", "柔軟"],
};

export default function ResultPage() {
  const router = useRouter();
  const { avatars, loaded, setAvatars, setBattle } = useGame();

  // 分身がいない（直接URLを開いた・古いデータが残っている等）ならトップへ戻す
  const ready = !!avatars && avatars.every((a) => a.profile);
  useEffect(() => {
    if (loaded && !ready) router.replace("/");
  }, [loaded, ready, router]);

  if (!avatars || !ready) return null;

  const goBattle = () => {
    setBattle(null); // 前のバトル結果を消す
    router.push("/battle");
  };

  const retry = () => {
    setAvatars(null); // 今の分身を消してやり直す
    setBattle(null);
    router.push("/diagnosis");
  };

  return (
    <div className="min-h-dvh bg-black text-white">
      <Screen>
        <div className="space-y-1">
          <h1 className="text-2xl font-black">診断結果</h1>
          <p className="text-sm text-zinc-500">2人の分身が誕生しました。</p>
        </div>
        <AvatarCard avatar={avatars[0]} playerNumber={1} colors={COLORS[0]} />
        <p className="text-center text-2xl font-black tracking-widest text-zinc-600">VS</p>
        <AvatarCard avatar={avatars[1]} playerNumber={2} colors={COLORS[1]} />
        <div className="space-y-3">
          <button
            onClick={goBattle}
            className="w-full rounded-full bg-white py-4 font-bold text-black active:bg-zinc-300"
          >
            バトル開始！
          </button>
          <button
            onClick={retry}
            className="w-full rounded-full border border-zinc-700 py-4 font-bold text-zinc-300 active:bg-zinc-800"
          >
            もう一度診断する
          </button>
        </div>
        <p className="text-center text-xs leading-relaxed text-zinc-600">
          ※この診断は MBTI をもとにした遊び用の簡易版です。正式な MBTI ではありません。
        </p>
      </Screen>
    </div>
  );
}

function AvatarCard({
  avatar,
  playerNumber,
  colors,
}: {
  avatar: Avatar;
  playerNumber: number;
  colors: (typeof COLORS)[number];
}) {
  const p = avatar.profile;
  const archetype = archetypeOf(p.scores);
  const details = axisDetails(p.scores); // |スコア| の大きい順

  return (
    <div className="overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900">
      {/* 上半分：丸を重ねた飾りと、大きなタイプ（4文字） */}
      <div className="relative flex h-44 flex-col items-center justify-center overflow-hidden">
        <div className={`absolute -top-16 -left-10 size-48 rounded-full ${colors.circleA}`} />
        <div className={`absolute -right-12 -bottom-20 size-44 rounded-full ${colors.circleB}`} />
        <p className="relative text-6xl font-black tracking-wider drop-shadow-lg">{p.type}</p>
        <p className="relative mt-1 text-xl font-black drop-shadow-lg">{p.archetype}</p>
        <p className="absolute top-3 right-4 text-xs font-bold tracking-[0.3em] text-white/80">
          PLAYER {playerNumber}
        </p>
      </div>

      {/* 下半分：キャラシート */}
      <div className="space-y-5 p-4">
        <div>
          <p className="text-lg font-bold">{avatar.name} の分身</p>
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

        {/* 攻撃性・打たれ強さ */}
        <div className="grid grid-cols-2 gap-3">
          <Param label="攻撃性" value={p.aggression} description={AGGRESSION_DESCRIPTIONS[p.aggression]} />
          <Param label="打たれ強さ" value={p.resilience} description={RESILIENCE_DESCRIPTIONS[p.resilience]} />
        </div>

        {/* 戦い方・弱点（|スコア| の大きい軸から順。|スコア| が 5 以上の軸には「強い」の印） */}
        <Section title="戦い方" color={colors.text}>
          {details.map((d) => (
            <Item key={d.axis} text={d.style} strong={d.strength === "強い"} />
          ))}
        </Section>
        <Section title="弱点" color="text-zinc-400">
          {details.map((d) => (
            <Item key={d.axis} text={d.weakness} strong={d.strength === "強い"} />
          ))}
        </Section>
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

function Param({ label, value, description }: { label: string; value: string; description: string }) {
  return (
    <div className="rounded-xl border border-zinc-800 p-3">
      <p className="text-xs text-zinc-500">{label}</p>
      <p className="font-bold">{value}</p>
      <p className="mt-1 text-xs leading-relaxed text-zinc-500">{description}</p>
    </div>
  );
}

function Section({ title, color, children }: { title: string; color: string; children: ReactNode }) {
  return (
    <div className="space-y-2 border-t border-zinc-800 pt-3">
      <p className={`text-sm font-bold ${color}`}>{title}</p>
      <ul className="space-y-1.5">{children}</ul>
    </div>
  );
}

function Item({ text, strong }: { text: string; strong: boolean }) {
  return (
    <li className="flex gap-2 text-sm leading-relaxed text-zinc-300">
      <span className="text-zinc-600">・</span>
      <span>
        {strong && (
          <span className="mr-1.5 rounded bg-white px-1.5 py-0.5 text-[10px] font-black text-black">強い</span>
        )}
        {text}
      </span>
    </li>
  );
}
