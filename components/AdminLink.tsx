"use client";
// このファイルは何をするか：
// 管理画面（/admin）へのボタン。管理者（lib/adminServer.ts）としてログインしている人にだけ出す。それ以外の人には、何も出さない。
// 管理者かどうかは、サーバーに聞いて決める（GET /api/admin/me）。
// ※ ボタンを隠すのは見た目だけ。管理画面の中身は、サーバーが管理者にしか返さない（app/api/admin/route.ts）。

import Link from "next/link";
import { useEffect, useState } from "react";

export default function AdminLink({ className = "" }: { className?: string }) {
  const [admin, setAdmin] = useState(false);

  useEffect(() => {
    let alive = true;
    fetch("/api/admin/me")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { admin?: boolean } | null) => {
        if (alive && data?.admin) setAdmin(true);
      })
      .catch(() => {}); // 聞けなければ、出さないだけ
    return () => {
      alive = false;
    };
  }, []);

  if (!admin) return null;
  return (
    <Link href="/admin" className={`rounded-full border-2 border-zinc-300 bg-white px-4 py-2 text-sm font-bold text-zinc-700 active:bg-zinc-100 ${className}`}>
      管理画面
    </Link>
  );
}
