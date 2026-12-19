// このファイルは何をするか：
// 診断画面（/diagnosis）。プレイヤー1 → プレイヤー2 の順に、名前入力と14問の質問への回答をしてもらう。
// 質問は「とてもそう思う〜全然思わない」の4択。質問は data/questions.ts、採点は lib/diagnosis.ts にある。
// 2人とも終わったら分身を作って保存し、紹介画面（/result）へ進む。
//
// 流れ: [P1 名前] → [P1 質問] → [P1 完了・交代] → [P2 名前] → [P2 質問] → [P2 完了] → /result

"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import Screen from "@/components/Screen";
import { useGame } from "@/context/GameContext";
import { ANSWER_CHOICES, questions } from "@/data/questions";
import { answersToAvatar } from "@/lib/diagnosis";
import type { Avatar, PlayerIndex } from "@/types";

type Step = "name" | "question" | "complete";

const CHOICE_MARKS = ["A", "B", "C", "D"];

export default function DiagnosisPage() {
  const router = useRouter();
  const { setAvatars } = useGame();

  const [player, setPlayer] = useState<PlayerIndex>(0); // 今答えているプレイヤー
  const [step, setStep] = useState<Step>("name");
  const [name, setName] = useState("");
  const [answers, setAnswers] = useState<number[]>([]); // 今のプレイヤーの回答（とてもそう思う=3 / ややそう思う=1 / あまり思わない=-1 / 全然思わない=-3）
  const [firstAvatar, setFirstAvatar] = useState<Avatar | null>(null); // P1の分身
  const [secondAvatar, setSecondAvatar] = useState<Avatar | null>(null); // P2の分身

  const questionIndex = answers.length;

  const answer = (value: number) => {
    const next = [...answers, value];
    if (next.length < questions.length) {
      setAnswers(next);
      return;
    }
    // このプレイヤーの回答が全部終わった → 完了画面へ
    const avatar = answersToAvatar(name, next, questions);
    if (player === 0) setFirstAvatar(avatar);
    else setSecondAvatar(avatar);
    setStep("complete");
  };

  const startPlayer2 = () => {
    setPlayer(1);
    setName("");
    setAnswers([]);
    setStep("name");
  };

  const showResult = () => {
    setAvatars([firstAvatar!, secondAvatar!]);
    router.push("/result");
  };

  // 左上の「←」：1つ前に戻る
  const goBack = () => {
    if (step === "question" && answers.length > 0) setAnswers(answers.slice(0, -1)); // 前の質問へ
    else if (step === "question") setStep("name"); // 名前入力へ
    else router.push("/"); // トップへ
  };

  // ===== 完了画面（P1 のあとは交代、P2 のあとは結果へ）=====
  if (step === "complete") {
    const isPlayer1 = player === 0;
    return (
      <Layout>
        <div className="flex flex-1 flex-col items-center justify-center gap-5 text-center">
          <span className="flex size-14 items-center justify-center rounded-full border border-zinc-800 bg-zinc-900 text-xl text-sky-400">
            ✦
          </span>
          <p className="text-sm font-bold tracking-widest text-zinc-400">プレイヤー{player + 1} 診断完了</p>
          <h1 className="text-4xl leading-tight font-black">
            {isPlayer1 ? (
              <>
                次は
                <br />
                プレイヤー2の番
              </>
            ) : (
              <>
                2人の分身が
                <br />
                誕生しました…
              </>
            )}
          </h1>
          <p className="leading-relaxed text-zinc-500">
            {isPlayer1
              ? "プレイヤー2にスマホを渡してください。"
              : `${questions.length}つの回答から、2人の戦い方を分析しました。`}
          </p>
          <WhiteButton onClick={isPlayer1 ? startPlayer2 : showResult}>
            {isPlayer1 ? "プレイヤー2の診断へ" : "結果を見る"}
          </WhiteButton>
        </div>
      </Layout>
    );
  }

  // ===== 名前入力 =====
  if (step === "name") {
    return (
      // プレイヤー2の名前入力では「←」を出さない（戻るとプレイヤー1の結果が消えるため）
      <Layout onBack={player === 0 ? goBack : undefined}>
        <p className="text-sm font-bold text-sky-400">プレイヤー{player + 1}</p>
        <h1 className="-mt-3 text-2xl font-bold">あなたの名前は？</h1>
        <input
          className="rounded-full border border-zinc-700 bg-zinc-900 px-5 py-4 text-base text-white placeholder:text-zinc-500 focus:border-sky-500 focus:outline-none"
          placeholder="ニックネーム（12文字まで）"
          value={name}
          maxLength={12}
          onChange={(e) => setName(e.target.value)}
        />
        <WhiteButton disabled={!name.trim()} onClick={() => setStep("question")}>
          診断スタート
        </WhiteButton>
      </Layout>
    );
  }

  // ===== 質問 =====
  const q = questions[questionIndex];
  // 進み具合（%）。答えた数で計算するので、最初は 0 で、答えるごとに伸びる。
  // プレイヤー2になると answers が空に戻るので、バーも 0 に戻る
  const progress = (questionIndex / questions.length) * 100;
  return (
    <Layout onBack={goBack}>
      {/* 進み具合（質問の上） */}
      <div className="space-y-2">
        <div className="flex justify-between text-sm">
          <span className="font-bold text-sky-400">
            プレイヤー{player + 1}（{name}）
          </span>
          <span className="text-zinc-500">
            {questionIndex + 1} / {questions.length} 問
          </span>
        </div>
        <div className="h-2 w-full rounded-full bg-zinc-800">
          <div className="h-full rounded-full bg-sky-500 transition-all" style={{ width: `${progress}%` }} />
        </div>
      </div>
      <div className="space-y-2">
        <h1 className="text-2xl leading-snug font-bold">{q.text}</h1>
        <p className="text-sm text-zinc-500">考えすぎず、直感で選んでください。</p>
      </div>
      <div className="flex flex-col gap-3">
        {ANSWER_CHOICES.map((c, i) => (
          <button
            key={c.value}
            onClick={() => answer(c.value)}
            className="flex items-center gap-3 rounded-full border border-sky-500/60 px-4 py-3 text-left font-bold text-sky-400 active:bg-sky-500/20"
          >
            <span className="flex size-7 shrink-0 items-center justify-center rounded-full border border-sky-500/60 text-xs">
              {CHOICE_MARKS[i]}
            </span>
            {c.label}
          </button>
        ))}
      </div>
      <p className="text-center text-sm text-zinc-500">回答すると次へ進みます</p>
    </Layout>
  );
}

// 黒背景＋上のバー（← ボタンとタイトル）。onBack を渡したときだけ「←」が出る
function Layout({ children, onBack }: { children: ReactNode; onBack?: () => void }) {
  return (
    <div className="min-h-dvh bg-black text-white">
      <Screen>
        <header className="-mx-5 -mt-8 flex h-14 items-center gap-3 border-b border-zinc-800 px-5">
          {onBack && (
            <button onClick={onBack} aria-label="戻る" className="-ml-2 px-2 text-2xl">
              ←
            </button>
          )}
          <span className="font-bold">AI分身診断</span>
        </header>
        {children}
      </Screen>
    </div>
  );
}

// 白くて丸いボタン（デザインの「診断を始める」「結果を見る」と同じ形）
function WhiteButton(props: { children: ReactNode; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      {...props}
      className="w-full rounded-full bg-white py-4 font-bold text-black active:bg-zinc-300 disabled:opacity-30"
    />
  );
}
