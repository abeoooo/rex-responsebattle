// このファイルは何をするか：
// QR コードを読み取る画面（/scan）。スマホのカメラで、PC の待機画面の QR コードを読む。
// 読めた URL がこのサイトの入口（/join?room=…）なら、そこへ進む。
// カメラの読み取りは、ブラウザの機能（BarcodeDetector）を使う。対応していない端末では、標準のカメラアプリで読むよう案内する。
//
// ※ レスバ（口論バトル）のことは内緒なので、画面に出す文言に「分身」「レスバ」「バトル」などを入れないこと。

"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Screen from "@/components/Screen";

// ブラウザの QR 読み取り機能の型（TypeScript の標準には入っていないので、ここで決める）
type DetectedCode = { rawValue: string };
type Detector = { detect: (source: CanvasImageSource) => Promise<DetectedCode[]> };
type DetectorClass = new (options: { formats: string[] }) => Detector;

const SCAN_INTERVAL_MS = 300; // 何ミリ秒ごとに、カメラの映像から QR を探すか

/** 読めた URL を、このサイトの中の道（/join?room=… など）に直す。このサイト以外の URL は null */
const toSitePath = (raw: string): string | null => {
  try {
    const url = new URL(raw, window.location.origin);
    if (url.origin !== window.location.origin) return null;
    return url.pathname + url.search;
  } catch {
    return null;
  }
};

export default function ScanPage() {
  const router = useRouter();
  const video = useRef<HTMLVideoElement>(null);
  // この端末でQRを読めるか（ブラウザで開いてから確かめる。サーバーでは null = まだ分からない）
  const supported = useSyncExternalStore(
    () => () => {},
    () => !!(window as unknown as { BarcodeDetector?: DetectorClass }).BarcodeDetector && !!navigator.mediaDevices?.getUserMedia,
    () => null,
  );
  const [message, setMessage] = useState<string | null>(null); // 画面に出す案内（読めなかった理由など）

  useEffect(() => {
    const DetectorCtor = (window as unknown as { BarcodeDetector?: DetectorClass }).BarcodeDetector;
    if (!DetectorCtor || !navigator.mediaDevices?.getUserMedia) return;

    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setInterval> | null = null;
    let stopped = false;
    const detector = new DetectorCtor({ formats: ["qr_code"] });

    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: "environment" }, audio: false })
      .then((s) => {
        if (stopped) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = s;
        if (video.current) {
          video.current.srcObject = s;
          void video.current.play();
        }
        timer = setInterval(async () => {
          const el = video.current;
          if (!el || el.readyState < 2) return; // 映像がまだ来ていないときは待つ
          try {
            const codes = await detector.detect(el);
            const raw = codes[0]?.rawValue;
            if (!raw) return;
            const path = toSitePath(raw);
            if (path && path.startsWith("/join")) {
              stopped = true;
              router.replace(path);
            } else {
              setMessage("このQRコードは、この画面では使えません。PCの画面のQRコードを写してください。");
            }
          } catch {
            // 読み取りの一回分の失敗は無視して、次の映像で読み直す
          }
        }, SCAN_INTERVAL_MS);
      })
      .catch(() => {
        setMessage("カメラを使えませんでした。カメラの許可を確かめて、もう一度開いてください。");
      });

    return () => {
      stopped = true;
      if (timer) clearInterval(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [router]);

  return (
    <div className="min-h-dvh bg-white text-zinc-900 dark:bg-black dark:text-white">
      <Screen>
        <div className="flex items-center gap-4">
          <Link href="/" className="text-xl" aria-label="戻る">
            ←
          </Link>
          <h1 className="text-2xl font-black">QRコードを読み取る</h1>
        </div>

        {supported === false ? (
          <p className="leading-relaxed text-zinc-600 dark:text-zinc-300">
            この端末では、この画面でQRコードを読めません。スマホの標準のカメラアプリで、PCの画面のQRコードを読んでください。
          </p>
        ) : (
          <>
            <p className="leading-relaxed text-zinc-600 dark:text-zinc-300">PCの画面のQRコードを、枠の中に写してください。</p>
            <div className="relative aspect-square w-full overflow-hidden rounded-2xl bg-black">
              <video ref={video} playsInline muted className="h-full w-full object-cover" aria-label="カメラの映像" />
              <div className="pointer-events-none absolute inset-8 rounded-2xl border-4 border-white/80" />
            </div>
            {message && <p className="text-sm text-red-600 dark:text-red-400">{message}</p>}
          </>
        )}
      </Screen>
    </div>
  );
}
