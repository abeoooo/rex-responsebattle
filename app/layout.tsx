// このファイルは何をするか：
// 全画面共通の外側（<html> と <body>）。GameProvider で囲むことで、
// どの画面からでも useGame() で分身やバトル結果を読み書きできるようにしている。

import type { Metadata, Viewport } from "next";
import "./globals.css";
import { GameProvider } from "@/context/GameContext";

export const metadata: Metadata = {
  title: "AI分身レスバ",
  description: "診断で生まれたAI分身同士がレスバする！",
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
