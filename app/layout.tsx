// このファイルは何をするか：
// 全画面共通の外側（<html> と <body>）。GameProvider で囲むことで、
// どの画面からでも useGame() で分身やバトル結果を読み書きできるようにしている。
// ViewBeat は、画面には何も出さず、「この画面を見ています」とサーバーへ知らせる部品（管理画面 /admin で、見ている端末を数えるため）。

import type { Metadata, Viewport } from "next";
import "./globals.css";
import { GameProvider } from "@/context/GameContext";
import ViewBeat from "@/components/ViewBeat";

export const metadata: Metadata = {
  // ブラウザのタブや、URL を共有したときに出る名前。レスバのことは内緒なので、性格診断に見せる
  title: "MBTI風 性格診断",
  description: "質問に答えて、あなたの性格タイプを見つけよう。",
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
        <ViewBeat />
      </body>
    </html>
  );
}
