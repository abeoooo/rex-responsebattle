// このファイルは何をするか：
// すべての画面で使う「外枠」。スマホ縦画面の幅に収めて、中央に寄せる。
// 画面を作るときは <Screen> ... </Screen> で中身を囲むだけでOK。
// <Screen bare> にすると、内側の余白とすき間をなくす（SNS風に、端から端まで線を引きたい画面用）。

import type { ReactNode } from "react";

export default function Screen({ children, bare = false }: { children: ReactNode; bare?: boolean }) {
  const spacing = bare ? "" : "gap-6 px-5 py-8";
  return <main className={`mx-auto flex min-h-dvh w-full max-w-md flex-col ${spacing}`}>{children}</main>;
}
