// このファイルは何をするか：
// 大きめのボタン部品（スマホで押しやすいサイズ）。全画面共通で使う。

import type { ButtonHTMLAttributes } from "react";

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary";
};

export default function Button({ variant = "primary", className = "", ...props }: Props) {
  const style =
    variant === "primary"
      ? "bg-zinc-900 text-white active:bg-zinc-700"
      : "bg-white text-zinc-900 border border-zinc-300 active:bg-zinc-100";
  return (
    <button
      className={`w-full rounded-xl px-4 py-4 text-base font-bold disabled:opacity-40 ${style} ${className}`}
      {...props}
    />
  );
}
