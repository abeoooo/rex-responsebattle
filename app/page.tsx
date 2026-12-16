// このファイルは何をするか：
// トップ画面（/）。アプリの紹介と、生まれる分身のタイプ一覧、スタートボタンを表示する。
// スタートを押すと前回のデータを消して診断画面へ進む。

"use client";

import { useRouter } from "next/navigation";
import Screen from "@/components/Screen";
import { useGame } from "@/context/GameContext";
import { questions } from "@/data/questions";

// 診断で生まれる分身のタイプ（data/questions.ts の TYPE_TABLE と名前をそろえている）
const TYPES = [
  { initial: "論", name: "論破王タイプ", stat: "論理力", text: "筋の通った反論で、相手の矛盾を突く。", color: "bg-sky-800" },
  { initial: "煽", name: "煽りの達人タイプ", stat: "煽り力", text: "挑発で相手のペースを崩していく。", color: "bg-rose-800" },
  { initial: "鋼", name: "鋼メンタルタイプ", stat: "メンタル", text: "何を言われても動じない、粘りの守り。", color: "bg-emerald-800" },
  { initial: "笑", name: "お笑い芸人タイプ", stat: "ユーモア", text: "ボケとツッコミで場の流れを奪う。", color: "bg-amber-700" },
];

export default function TopPage() {
  const router = useRouter();
  const { reset } = useGame();

  const start = () => {
    reset();
    router.push("/diagnosis");
  };

  return (
    // 画面全体を黒背景にする
    <div className="min-h-dvh bg-black text-white">
      <Screen>
        <h1 className="text-4xl leading-tight font-black">
          あなたの分身は、
          <br />
          どんな人？
        </h1>
        <p className="leading-relaxed text-zinc-300">
          {questions.length}つの質問で、あなたの口ゲンカのスタイルを見つけよう。生まれたAI分身同士が、レスバで勝負します。
        </p>

        {/* 紹介カード：上半分は青と紫の丸を重ねた飾り、下半分は説明 */}
        <div className="overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900">
          <div className="relative flex h-52 items-center justify-center overflow-hidden">
            <div className="absolute -top-12 -right-12 size-48 rounded-full bg-sky-500" />
            <div className="absolute -bottom-24 -left-10 size-52 rounded-full bg-violet-500" />
            <p className="relative text-8xl font-black tracking-tighter">VS</p>
            <span className="absolute right-3 bottom-3 rounded-full bg-white px-3 py-1 text-xs font-bold text-black">
              {questions.length} QUESTIONS
            </span>
          </div>
          <div className="space-y-1 p-4">
            <p className="text-sm text-zinc-500">AI分身レスバ</p>
            <p className="font-bold">3分でわかる、あなたの分身</p>
            <p className="text-sm text-zinc-500">4つのステータスから、戦い方を決めます。</p>
          </div>
        </div>

        <div className="space-y-3">
          <button
            onClick={start}
            className="w-full rounded-full bg-white py-4 font-bold text-black active:bg-zinc-300"
          >
            診断を始める
          </button>
          <div className="flex justify-between text-sm text-zinc-500">
            <span>約3分・2人で遊ぶ</span>
            <span>審判AIが採点</span>
          </div>
        </div>

        {/* 分身のタイプ一覧 */}
        <section className="-mx-5 border-t border-zinc-800 pt-5">
          <h2 className="px-5 pb-3 text-xl font-bold">どんな分身が生まれる？</h2>
          <ul className="divide-y divide-zinc-800 border-t border-zinc-800">
            {TYPES.map((t) => (
              <li key={t.name} className="flex gap-3 px-5 py-4">
                <span
                  className={`flex size-10 shrink-0 items-center justify-center rounded-full font-bold ${t.color}`}
                >
                  {t.initial}
                </span>
                <div className="space-y-1">
                  <p className="text-sm">
                    <span className="font-bold">{t.name}</span>
                    <span className="text-zinc-500"> · 得意：{t.stat}</span>
                  </p>
                  <p className="leading-relaxed">{t.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      </Screen>
    </div>
  );
}
