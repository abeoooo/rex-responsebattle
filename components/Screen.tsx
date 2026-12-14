// このファイルは何をするか：
// すべての画面で使う「外枠」。スマホ縦画面の幅に収めて、中央に寄せる。
// 画面を作るときは <Screen> ... </Screen> で中身を囲むだけでOK。

import type { ReactNode } from "react";

export default function Screen({ children }: { children: ReactNode }) {
  return <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-6 px-5 py-8">{children}</main>;
}
