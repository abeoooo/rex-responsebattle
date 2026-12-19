// このファイルは何をするか：
// 診断画面（/diagnosis）。スマホの持ち主1人に、名前入力と14問の質問への回答をしてもらう。
// （診断は1人1台のスマホでやる。相手の分身とのバトルは、別の画面で行う）
// ※ レスバ（口論バトル）のことは会場の画面まで内緒にするので、この画面は「ただの性格診断」に見せる。
//   画面に出す文言に「分身」「バトル」「戦い方」などを入れないこと。
// 質問は「とてもそう思う〜全然思わない」の4択。質問は data/questions.ts、採点は lib/diagnosis.ts にある。
// 答え終わったら自分の分身（myAvatar）を作って保存し、結果画面（/result）へ進む。
//
// 流れ: [名前] → [質問] → [完了] → /result

"use client";

import { useLayoutEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import Screen from "@/components/Screen";
import { useGame } from "@/context/GameContext";
import { ANSWER_CHOICES, questions } from "@/data/questions";
import { answersToAvatar } from "@/lib/diagnosis";

type Step = "name" | "question" | "complete";

const CHOICE_MARKS = ["A", "B", "C", "D"];

export default function DiagnosisPage() {
  const router = useRouter();
  const { setMyAvatar } = useGame();

  const [step, setStep] = useState<Step>("name");
  const [name, setName] = useState("");
  const [answers, setAnswers] = useState<number[]>([]); // 回答（とてもそう思う=3 / ややそう思う=1 / あまり思わない=-1 / 全然思わない=-3）

  const questionIndex = answers.length;

  // この Next.js は、ほかの画面へ移っても診断画面を消さずに隠して、状態を残しておく。
  // 診断が終わった状態で画面が隠れたら、次に開いたとき最初から始められるように戻しておく
  // （途中まで答えた状態は残す）。名前はそのまま残すので、やり直すときに打ち直さなくてよい
  useLayoutEffect(() => {
    return () => {
      if (step === "complete") {
        setStep("name");
        setAnswers([]);
      }
    };
  }, [step]);

  const answer = (value: number) => {
    const next = [...answers, value];
    if (next.length < questions.length) {
      setAnswers(next);
      return;
    }
    // 全部答え終わった → 分身を作って保存し、完了画面へ
    setMyAvatar(answersToAvatar(name, next, questions));
    setStep("complete");
  };

  // 左上の「←」：1つ前に戻る
  const goBack = () => {
    if (step === "question" && answers.length > 0) setAnswers(answers.slice(0, -1)); // 前の質問へ
    else if (step === "question") setStep("name"); // 名前入力へ
    else router.push("/"); // トップへ
  };

  // ===== 完了画面 =====
  if (step === "complete") {
    return (
      <Layout>
        <div className="flex flex-1 flex-col items-center justify-center gap-5 text-center">
          <span className="flex size-14 items-center justify-center rounded-full border border-zinc-800 bg-zinc-900 text-xl text-sky-400">
            ✦
          </span>
          <p className="text-sm font-bold tracking-widest text-zinc-400">診断完了</p>
          <h1 className="text-4xl leading-tight font-black">
            あなたのタイプが
            <br />
            わかりました…
          </h1>
          <p className="leading-relaxed text-zinc-500">{questions.length}問の回答から、あなたの性格を分析しました。</p>
          <WhiteButton onClick={() => router.push("/result")}>結果を見る</WhiteButton>
        </div>
      </Layout>
    );
  }

  // ===== 名前入力 =====
  if (step === "name") {
    return (
      <Layout onBack={goBack}>
        <h1 className="text-2xl font-bold">あなたの名前は？</h1>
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
  const progress = (questionIndex / questions.length) * 100;
  return (
    <Layout onBack={goBack}>
      {/* 進み具合（質問の上） */}
      <div className="space-y-2">
        <div className="flex justify-between text-sm">
          <span className="font-bold text-sky-400">
            {name} さん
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
          <span className="font-bold">MBTI風 性格診断</span>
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
