// このファイルは何をするか：
// 診断画面（/diagnosis）。スマホの持ち主1人に、20問の質問へ回答してもらう。
// 名前は入力してもらわない。Discord でログインしている人は、Discord の名前を使う
// （ログインの仕組みが動いていないとき・ログインしていないときは「ゲスト」にする）。
// （診断は1人1台のスマホでやる。相手の分身とのバトルは、別の画面で行う）
// ※ レスバ（口論バトル）のことは会場の画面まで内緒にするので、この画面は「ただの性格診断」に見せる。
//   画面に出す文言に「分身」「バトル」「戦い方」などを入れないこと。
// 質問は「とてもそう思う〜全然思わない」の4択。質問は data/questions.ts、採点は lib/diagnosis.ts にある。
// 答え終わったら自分の分身（myAvatar）を作って保存し、結果画面（/result）へ進む。
// 全部の質問に同じ答えを選んだとき（同じボタンを押し続けたとき）は、必ず同じタイプになってしまうので、
// 「もう一度答える？」と聞く（そのまま結果を見ることもできる）。
//
// 流れ: [質問] →（全部同じ答えなら [確認]）→ [完了] → /result

"use client";

import { useEffect, useLayoutEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import Header from "@/components/Header";
import Screen from "@/components/Screen";
import { useGame } from "@/context/GameContext";
import { ANSWER_CHOICES, questions } from "@/data/questions";
import { fetchMe } from "@/lib/authClient";
import { answersToAvatar, isAllSameAnswer } from "@/lib/diagnosis";

type Step = "question" | "same" | "complete";

const CHOICE_MARKS = ["A", "B", "C", "D"];

/** Discord でログインしていない人の名前（ふだんの開発や、QR コードを通らずに開いたとき） */
const GUEST_NAME = "ゲスト";

export default function DiagnosisPage() {
  const router = useRouter();
  const { setMyAvatar } = useGame();

  const [step, setStep] = useState<Step>("question");
  const [name, setName] = useState(""); // Discord の名前。調べ終わるまでは空
  const [answers, setAnswers] = useState<number[]>([]); // 回答（とてもそう思う=3 / ややそう思う=1 / あまり思わない=-1 / 全然思わない=-3）

  const questionIndex = answers.length;

  // 名前は、Discord でログインしている人の名前を使う（入力はしてもらわない）
  useEffect(() => {
    let cancelled = false;
    fetchMe().then((me) => {
      if (!cancelled) setName(me.user?.name ?? GUEST_NAME);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // この Next.js は、ほかの画面へ移っても診断画面を消さずに隠して、状態を残しておく。
  // 診断が終わった状態で画面が隠れたら、次に開いたとき最初から始められるように戻しておく
  // （途中まで答えた状態は残す）。結果画面からブラウザの「戻る」で来たときなどのため
  useLayoutEffect(() => {
    return () => {
      if (step === "complete") {
        setStep("question");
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
    setMyAvatar(answersToAvatar(name || GUEST_NAME, next, questions));
    // 全部同じ答えだったら、先に「もう一度答える？」と聞く
    setStep(isAllSameAnswer(next) ? "same" : "complete");
  };

  // 最初の質問からやり直す
  const restart = () => {
    setAnswers([]);
    setStep("question");
  };

  // 左上の「←」：1つ前に戻る
  const goBack = () => {
    if (step === "question" && answers.length > 0) setAnswers(answers.slice(0, -1)); // 前の質問へ
    else router.push("/"); // トップへ
  };

  // ===== 確認：全部同じ答えだったとき =====
  if (step === "same") {
    return (
      <Layout>
        <div className="flex flex-1 flex-col items-center justify-center gap-5 text-center">
          <p className="text-sm font-bold tracking-widest text-zinc-500 dark:text-zinc-400">ちょっと待って</p>
          <h1 className="text-3xl leading-tight font-black">
            全部、同じ答えに
            <br />
            なっています
          </h1>
          <p className="leading-relaxed text-zinc-500">
            同じ答えばかりだと、
            <br />
            あなたらしいタイプが出にくくなります。
          </p>
          <WhiteButton onClick={restart}>もう一度答える</WhiteButton>
          <button onClick={() => setStep("complete")} className="text-sm font-bold text-zinc-500 underline underline-offset-4">
            このまま結果を見る
          </button>
        </div>
      </Layout>
    );
  }

  // ===== 完了画面 =====
  if (step === "complete") {
    return (
      <Layout>
        <div className="flex flex-1 flex-col items-center justify-center gap-5 text-center">
          <span className="flex size-14 items-center justify-center rounded-full border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-xl text-sky-600 dark:text-sky-400">
            ✦
          </span>
          <p className="text-sm font-bold tracking-widest text-zinc-500 dark:text-zinc-400">診断完了</p>
          <h1 className="text-4xl leading-tight font-black">
            あなたのタイプが
            <br />
            わかりました…
          </h1>
          <p className="leading-relaxed text-zinc-500">
            {questions.length}問の回答から、
            <br />
            あなたの性格を分析しました。
          </p>
          <WhiteButton onClick={() => router.push("/result")}>結果を見る</WhiteButton>
        </div>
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
          {/* 名前を調べ終わるまでは、空のままにしておく（進み具合の表示がずれないように、枠は残す） */}
          <span className="min-w-0 truncate font-bold text-sky-600 dark:text-sky-400">{name && `${name} さん`}</span>
          <span className="text-zinc-500">
            {questionIndex + 1} / {questions.length} 問
          </span>
        </div>
        <div className="h-2 w-full rounded-full bg-zinc-200 dark:bg-zinc-800">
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
            className="flex items-center gap-3 rounded-full border border-sky-500/60 px-4 py-3 text-left font-bold text-sky-600 dark:text-sky-400 active:bg-sky-500/20"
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

// 背景（明るい画面では白、暗い画面では黒）＋上のバー（← ボタンとタイトル）。onBack を渡したときだけ「←」が出る
function Layout({ children, onBack }: { children: ReactNode; onBack?: () => void }) {
  return (
    <div className="min-h-dvh bg-white text-zinc-900 dark:bg-black dark:text-white">
      <Screen>
        <Header onBack={onBack} />
        {children}
      </Screen>
    </div>
  );
}

// 丸いボタン（デザインの「診断を始める」「結果を見る」と同じ形）。明るい画面では黒、暗い画面では白
function WhiteButton(props: { children: ReactNode; onClick: () => void }) {
  return <button {...props} className="w-full rounded-full bg-zinc-900 py-4 font-bold text-white active:bg-zinc-700 dark:bg-white dark:text-black dark:active:bg-zinc-300" />;
}
