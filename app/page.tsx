// このファイルは何をするか：
// トップ画面（/）。タイトルとスタートボタンだけ。押すと前回のデータを消して診断画面へ進む。

"use client";

import { useRouter } from "next/navigation";
import Button from "@/components/Button";
import Screen from "@/components/Screen";
import { useGame } from "@/context/GameContext";

export default function TopPage() {
  const router = useRouter();
  const { reset } = useGame();

  const start = () => {
    reset();
    router.push("/diagnosis");
  };

  return (
    <Screen>
      <div className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
        <p className="text-6xl">🥊</p>
        <h1 className="text-3xl font-black">AI分身レスバ</h1>
        <p className="text-zinc-600">
          診断で生まれたあなたの分身が、
          <br />
          相手の分身と口論で勝負！
        </p>
      </div>
      <Button onClick={start}>スタート</Button>
    </Screen>
  );
}
