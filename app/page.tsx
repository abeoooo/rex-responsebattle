// このファイルは何をするか：
// トップ画面（/）。診断の紹介と、診断でわかるタイプの一覧、スタートボタンを表示する。
// スタートを押すと前回のデータを消して診断画面へ進む。
//
// ※ レスバ（口論バトル）のことは会場の画面まで内緒にするので、この画面は「ただの MBTI 風の性格診断」に見せる。
//   画面に出す文言に「分身」「レスバ」「バトル」「戦い方」などを入れないこと。

"use client";

import { useRouter } from "next/navigation";
import AdminLink from "@/components/AdminLink";
import Screen from "@/components/Screen";
import { useGame } from "@/context/GameContext";
import { questions } from "@/data/questions";
import { ARCHETYPES } from "@/lib/diagnosis";

// 診断でわかるタイプ（lib/diagnosis.ts の ARCHETYPES を、S/N と T/F の組み合わせごとに並べる）
const TYPES = [
  { key: "NT", initial: "理", letters: "N × T", color: "bg-sky-800" },
  { key: "NF", initial: "想", letters: "N × F", color: "bg-violet-800" },
  { key: "ST", initial: "現", letters: "S × T", color: "bg-emerald-800" },
  { key: "SF", initial: "情", letters: "S × F", color: "bg-amber-700" },
].map((t) => ({ ...t, ...ARCHETYPES[t.key] }));

export default function TopPage() {
  const router = useRouter();
  const { reset } = useGame();

  const start = () => {
    reset();
    router.push("/diagnosis");
  };

  return (
    // 画面全体の背景。明るい画面では白、スマホが暗い画面の設定なら黒（globals.css の dark を参照）
    <div className="min-h-dvh bg-white text-zinc-900 dark:bg-black dark:text-white">
      <Screen>
        <h1 className="text-4xl leading-tight font-black">
          あなたは、
          <br />
          どんなタイプ？
        </h1>
        <p className="leading-relaxed text-zinc-600 dark:text-zinc-300">
          {questions.length}の質問に答えて、あなたの性格タイプを見つけよう。直感で答えるだけでOKです。
        </p>

        {/* 紹介カード：上半分は青と紫の丸を重ねた飾り、下半分は説明 */}
        <div className="overflow-hidden rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900">
          <div className="relative flex h-52 items-center justify-center overflow-hidden">
            <div className="absolute -top-12 -right-12 size-48 rounded-full bg-sky-500" />
            <div className="absolute -bottom-24 -left-10 size-52 rounded-full bg-violet-500" />
            <p className="relative text-8xl font-black tracking-tighter text-zinc-900 dark:text-white">?</p>
            <span className="absolute right-3 bottom-3 rounded-full bg-white px-3 py-1 text-xs font-bold text-black">
              {questions.length} QUESTIONS
            </span>
          </div>
          <div className="space-y-1 p-4">
            <p className="text-sm text-zinc-500">MBTI風 性格診断</p>
            <p className="font-bold">4分でわかる、あなたの性格</p>
            <p className="text-sm text-zinc-500">4つの軸から、あなたのタイプを判定します。</p>
          </div>
        </div>

        <div className="space-y-3">
          <button
            onClick={start}
            className="w-full rounded-full bg-zinc-900 py-4 font-bold text-white active:bg-zinc-700 dark:bg-white dark:text-black dark:active:bg-zinc-300"
          >
            診断を始める
          </button>
          <button
            onClick={() => router.push("/scan")}
            className="w-full rounded-full border border-zinc-300 py-4 font-bold text-zinc-900 active:bg-zinc-100 dark:border-zinc-700 dark:text-white dark:active:bg-zinc-900"
          >
            QRコードを読み取る
          </button>
          <div className="flex justify-between text-sm text-zinc-500">
            <span>約4分・{questions.length}問</span>
            <span>結果はすぐわかる</span>
          </div>
        </div>

        {/* タイプ一覧 */}
        <section className="-mx-5 border-t border-zinc-200 dark:border-zinc-800 pt-5">
          <h2 className="px-5 pb-3 text-xl font-bold">どんなタイプがある？</h2>
          <ul className="divide-y divide-zinc-200 dark:divide-zinc-800 border-t border-zinc-200 dark:border-zinc-800">
            {TYPES.map((t) => (
              <li key={t.key} className="flex gap-3 px-5 py-4">
                <span
                  className={`flex size-10 shrink-0 items-center justify-center rounded-full font-bold text-white ${t.color}`}
                >
                  {t.initial}
                </span>
                <div className="space-y-1">
                  <p className="text-sm">
                    <span className="font-bold">{t.name}</span>
                    <span className="text-zinc-500"> · {t.letters}</span>
                  </p>
                  <p className="leading-relaxed">{t.description}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        {/* 管理画面へのボタン。管理者としてログインしている人にだけ出る（ふつうの人には何も出ない） */}
        <AdminLink className="self-center" />
      </Screen>
    </div>
  );
}
