// このファイルは何をするか：
// 全画面共通の外側（<html> と <body>）。GameProvider で囲むことで、
// どの画面からでも useGame() で分身やバトル結果を読み書きできるようにしている。

import type { Metadata, Viewport } from "next";
import "./globals.css";
import { GameProvider } from "@/context/GameContext";

// ブラウザのタブに出るタイトルと、リンクを共有したときなどに出る説明文。
// レスバ（口論バトル）のことは会場の画面まで内緒にするので、ただの MBTI 診断に見せている
export const metadata: Metadata = {
  title: "MBTI診断",
  description: "14の質問でわかる、あなたの性格タイプ",
};

// スマホで拡大されないようにする
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ja">
      <body className="antialiased">
        <GameProvider>{children}</GameProvider>
      </body>
    </html>
  );
}
