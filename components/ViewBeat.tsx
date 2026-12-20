"use client";
// このファイルは何をするか：
// 「この画面を見ています」と、30秒ごとにサーバーへ知らせる部品（POST /api/beat）。画面には何も出さない。
// 全部の画面の外側（app/layout.tsx）に置いてあるので、どの画面を開いていても動く。
// 管理画面（/admin）で「いま何台が、どの画面を見ているか」を出すためのもの（数え方は lib/adminRules.ts）。
//   ・タブが裏に回っているあいだ（見えていないあいだ）は知らせない。表に戻ったら、すぐ1回知らせる
//   ・端末の番号は、このブラウザが最初に作って覚えておく、意味のない文字（localStorage）。名前や接続元とは関係ない
//   ・知らせに失敗しても、何もしない（遊ぶのには関係ないため）

import { useEffect } from "react";
import { BEAT_INTERVAL_MS } from "@/lib/adminRules";

const DEVICE_ID_KEY = "rex-device-id";

/** この端末の番号。なければ作って覚える */
function getDeviceId(): string {
  try {
    const saved = localStorage.getItem(DEVICE_ID_KEY);
    if (saved) return saved;
  } catch {
    // 覚えられない設定のブラウザ。このページを開いているあいだだけの番号になる
  }
  // crypto.randomUUID は https でしか使えないので、無いときは Math.random で作る
  const id =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join("");
  try {
    localStorage.setItem(DEVICE_ID_KEY, id);
  } catch {
    // 上と同じ
  }
  return id;
}

export default function ViewBeat() {
  useEffect(() => {
    const device = getDeviceId();
    const beat = () => {
      if (document.visibilityState !== "visible") return;
      const path = window.location.pathname; // 知らせる瞬間に開いている画面（画面を移っても、次の知らせで新しい画面になる）
      if (path.startsWith("/admin")) return; // 管理画面は数えない
      fetch("/api/beat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ device, path }),
        keepalive: true,
      }).catch(() => {});
    };
    beat();
    const timer = setInterval(beat, BEAT_INTERVAL_MS);
    document.addEventListener("visibilitychange", beat);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", beat);
    };
  }, []);

  return null;
}
