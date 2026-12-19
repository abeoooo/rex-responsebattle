// このファイルは何をするか：
// URL を QR コードにして出す部品。まわりに白い余白がないと読み取りにくいので、白い枠の中に描く。
// 使い方：<QrCode url="https://..." size={160} label="投票用の QR コード" />
// 使っている場所：待機画面（見るだけの人の入口）、バトル画面の右の列（スマホで見る）、勝敗画面（投票中の観客の入口）

"use client";

import { useEffect, useRef } from "react";
import QRCode from "qrcode";

export default function QrCode({ url, size, label, className = "" }: { url: string; size: number; label: string; className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);

  // URL が決まったら（変わったら）、描き直す
  useEffect(() => {
    if (!canvas.current) return;
    QRCode.toCanvas(canvas.current, url, { width: size, margin: 2 }).catch(() => {});
  }, [url, size]);

  return (
    <div className={`shrink-0 rounded-xl bg-white p-1 ${className}`}>
      <canvas ref={canvas} width={size} height={size} aria-label={label} className="block" />
    </div>
  );
}
