// このファイルは何をするか：
// 診断画面（/diagnosis）。プレイヤー1 → プレイヤー2 の順に、名前入力と質問への回答をしてもらう。
// 2人とも終わったら分身を作って保存し、紹介画面（/result）へ進む。
//
// 流れ: [P1 名前] → [P1 質問1〜5] → [交代画面] → [P2 名前] → [P2 質問1〜5] → /result

"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Button from "@/components/Button";
import Screen from "@/components/Screen";
import { useGame } from "@/context/GameContext";
import { answersToAvatar, questions } from "@/data/questions";
import type { Avatar, PlayerIndex } from "@/types";

type Step = "name" | "question" | "handover";

export default function DiagnosisPage() {
  const router = useRouter();
  const { setAvatars } = useGame();

  const [player, setPlayer] = useState<PlayerIndex>(0); // 今答えているプレイヤー
  const [step, setStep] = useState<Step>("name");
  const [name, setName] = useState("");
  const [answers, setAnswers] = useState<number[]>([]); // 今のプレイヤーの回答
  const [firstAvatar, setFirstAvatar] = useState<Avatar | null>(null); // P1の分身

  const questionIndex = answers.length;

  const answer = (choiceIndex: number) => {
    const next = [...answers, choiceIndex];
    if (next.length < questions.length) {
      setAnswers(next);
      return;
    }
    // このプレイヤーの回答が全部終わった
    const avatar = answersToAvatar(name, next);
    if (player === 0) {
      setFirstAvatar(avatar);
      setStep("handover");
    } else {
      setAvatars([firstAvatar!, avatar]);
      router.push("/result");
    }
  };

  const startPlayer2 = () => {
    setPlayer(1);
    setName("");
    setAnswers([]);
    setStep("name");
  };

  // ===== 交代画面 =====
  if (step === "handover") {
    return (
      <Screen>
        <div className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
          <p className="text-5xl">📱➡️</p>
          <p className="text-xl font-bold">プレイヤー2にスマホを渡してください</p>
        </div>
        <Button onClick={startPlayer2}>プレイヤー2の診断へ</Button>
      </Screen>
    );
  }

  // ===== 名前入力 =====
  if (step === "name") {
    return (
      <Screen>
        <h1 className="text-xl font-bold">プレイヤー{player + 1}の名前</h1>
        <input
          className="rounded-xl border border-zinc-300 bg-white px-4 py-3 text-base"
          placeholder="ニックネーム"
          value={name}
          maxLength={12}
          onChange={(e) => setName(e.target.value)}
        />
        <Button disabled={!name.trim()} onClick={() => setStep("question")}>
          診断スタート
        </Button>
      </Screen>
    );
  }

  // ===== 質問 =====
  const q = questions[questionIndex];
  return (
    <Screen>
      <p className="text-sm text-zinc-500">
        プレイヤー{player + 1}（{name}）・ Q{questionIndex + 1} / {questions.length}
      </p>
      <h1 className="text-xl font-bold">{q.text}</h1>
      <div className="flex flex-col gap-3">
        {q.choices.map((c, i) => (
          <Button key={i} variant="secondary" onClick={() => answer(i)}>
            {c.label}
          </Button>
        ))}
      </div>
    </Screen>
  );
}
