// このファイルは何をするか：
// PC の待機画面（/host）。会場のスクリーンに映す画面。
// 1. 開くと部屋ができて、スマホ用の入口（QR コード）が出る
// 2. スマホで診断を終えた人の分身が、右側に順に並ぶ（2秒ごとに更新、最大4人）
// 3. 「バトル開始」を押すと、バトル画面（/battle）へ進む
//
// この画面だけは PC の横長の画面が前提（ほかの画面はスマホ縦）。

"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import { useGame } from "@/context/GameContext";
import { createRoom, fetchRoom, startRoom } from "@/lib/roomClient";
import { MIN_PLAYERS_TO_START, canStart, pickFighters, type Participant, type Room } from "@/lib/roomRules";
import type { Stats } from "@/types";

const POLL_INTERVAL_MS = 2000; // 参加者の一覧を更新する間隔
const HOST_ROOM_KEY = "rex-host-room-code"; // 再読み込みしても同じ部屋を使えるように、部屋コードを覚えておく
const QR_SIZE_PX = 320; // QR コードの大きさ。会場の後ろの席からでも読めるように大きめにする

// ステータスの表示名
const STAT_LABELS: Record<keyof Stats, string> = { logic: "論理力", provoke: "煽り力", mental: "メンタル", humor: "ユーモア" };
const STAT_KEYS = Object.keys(STAT_LABELS) as (keyof Stats)[];
const SLOT_COLORS = ["bg-rose-500", "bg-sky-500", "bg-emerald-500", "bg-amber-500"]; // 参加者ごとの色

const errorMessage = (e: unknown) => (e instanceof Error ? e.message : "エラーが発生しました");

export default function HostPage() {
  const router = useRouter();
  const { setAvatars, setBattle } = useGame();
  const [room, setRoom] = useState<Room | null>(null);
  const [joinUrl, setJoinUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const opened = useRef(false);
  const qrCanvas = useRef<HTMLCanvasElement>(null); // QR コードを描く場所

  /** 部屋を用意する。forceNew が false なら、前に作った部屋がまだ待機中のとき、それを使う */
  const openRoom = async (forceNew: boolean) => {
    setError(null);
    try {
      const savedCode = forceNew ? null : sessionStorage.getItem(HOST_ROOM_KEY);
      let next = savedCode ? await fetchRoom(savedCode).catch(() => null) : null;
      if (!next || next.status !== "waiting") next = await createRoom();

      sessionStorage.setItem(HOST_ROOM_KEY, next.code);
      setJoinUrl(`${window.location.origin}/join?room=${next.code}`);
      setRoom(next);
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  // 画面を開いたら、最初の1回だけ部屋を用意する
  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    openRoom(false);
  }, []);

  // 参加用の URL が決まったら、QR コードを描く
  useEffect(() => {
    if (!joinUrl || !qrCanvas.current) return;
    QRCode.toCanvas(qrCanvas.current, joinUrl, { width: QR_SIZE_PX, margin: 2 }).catch(() => {
      setError("QR コードを作れませんでした。下の URL をスマホで開いてください。");
    });
  }, [joinUrl]);

  // 待機中は、2秒ごとに参加者の一覧を取り直す
  const code = room?.code;
  const waiting = room?.status === "waiting";
  useEffect(() => {
    if (!code || !waiting) return;
    const timer = setInterval(() => {
      fetchRoom(code)
        .then(setRoom)
        .catch(() => {}); // 一時的な通信エラーは無視して、次の回でやり直す
    }, POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [code, waiting]);

  /** バトル開始：部屋を「始まった」にして、対戦する2体を決めてバトル画面へ */
  const start = async () => {
    if (!room) return;
    setStarting(true);
    setError(null);
    try {
      const started = await startRoom(room.code);
      const fighters = pickFighters(started.participants);
      if (!fighters) throw new Error(`${MIN_PLAYERS_TO_START}人以上そろってから始めてください`);
      setBattle(null); // 前回のバトル結果を消す
      setAvatars(fighters);
      router.push("/battle");
    } catch (e) {
      setError(errorMessage(e));
      setStarting(false);
    }
  };

  const participants = room?.participants ?? [];
  const maxPlayers = room?.maxPlayers ?? 4;

  return (
    <main className="flex min-h-dvh flex-col gap-8 bg-black px-10 py-8 text-white">
      <header className="flex items-end justify-between">
        <div>
          <p className="text-sm font-bold tracking-widest text-zinc-500">AI分身レスバ</p>
          <h1 className="text-5xl font-black">参加者を待っています</h1>
        </div>
        <p className="text-2xl font-bold text-zinc-400">
          <span className="text-5xl font-black text-white">{participants.length}</span> / {maxPlayers} 人
        </p>
      </header>

      {error && <p className="rounded-xl bg-rose-950 px-5 py-3 font-bold text-rose-200">{error}</p>}

      <div className="grid flex-1 grid-cols-1 gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        {/* 左：スマホ用の入口 */}
        <section className="flex flex-col items-center justify-center gap-5 rounded-3xl border border-zinc-800 bg-zinc-900 p-8 text-center">
          <p className="text-xl font-bold">スマホで読み取って参加しよう</p>
          {/* QR コード。黒い画面の上でも読めるように、白い枠の中に描く */}
          <div className="rounded-2xl bg-white p-2">
            <canvas ref={qrCanvas} width={QR_SIZE_PX} height={QR_SIZE_PX} aria-label="参加用の QR コード" />
          </div>
          <div>
            <p className="text-sm text-zinc-500">部屋コード</p>
            <p className="font-mono text-6xl font-black tracking-[0.2em]">{room?.code ?? "····"}</p>
          </div>
          <p className="font-mono text-sm break-all text-zinc-400">{joinUrl}</p>
        </section>

        {/* 右：参加者の一覧（空いている席は点線で表示） */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {Array.from({ length: maxPlayers }, (_, i) => (
            <ParticipantCard key={participants[i]?.id ?? `empty-${i}`} index={i} participant={participants[i]} />
          ))}
        </section>
      </div>

      <footer className="flex items-center justify-between gap-6">
        <button onClick={() => openRoom(true)} className="rounded-full border border-zinc-700 px-5 py-3 text-sm font-bold text-zinc-300">
          新しい部屋を作り直す
        </button>
        <div className="flex items-center gap-5">
          <p className="text-sm text-zinc-400">
            {participants.length < MIN_PLAYERS_TO_START
              ? `${MIN_PLAYERS_TO_START}人そろうと始められます`
              : participants.length > MIN_PLAYERS_TO_START
                ? "いまは、先に参加した2人で対戦します"
                : "準備OK！"}
          </p>
          <button
            onClick={start}
            disabled={!room || !canStart(room) || starting}
            className="rounded-full bg-white px-12 py-5 text-2xl font-black text-black disabled:opacity-30"
          >
            {starting ? "準備中…" : "バトル開始"}
          </button>
        </div>
      </footer>
    </main>
  );
}

/** 参加者1人分のカード。participant がなければ「空いている席」を表示する */
function ParticipantCard({ index, participant }: { index: number; participant?: Participant }) {
  if (!participant) {
    return (
      <div className="flex min-h-40 items-center justify-center rounded-3xl border-2 border-dashed border-zinc-800 text-zinc-600">
        <p className="animate-pulse font-bold">参加待ち…</p>
      </div>
    );
  }

  const { avatar } = participant;
  return (
    <div className="flex min-h-40 flex-col gap-3 rounded-3xl border border-zinc-800 bg-zinc-900 p-5">
      <div className="flex items-center gap-3">
        <span className={`flex size-12 shrink-0 items-center justify-center rounded-full text-xl font-black ${SLOT_COLORS[index % SLOT_COLORS.length]}`}>
          {index + 1}
        </span>
        <div className="min-w-0">
          <p className="truncate text-2xl font-black">{avatar.name}</p>
          <p className="truncate text-sm text-zinc-400">{avatar.type}</p>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
        {STAT_KEYS.map((key) => (
          <div key={key} className="flex items-center gap-2">
            <span className="w-16 shrink-0 text-zinc-400">{STAT_LABELS[key]}</span>
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-zinc-800">
              <div className="h-full rounded-full bg-white" style={{ width: `${avatar.stats[key] * 10}%` }} />
            </div>
            <span className="w-5 text-right font-bold tabular-nums">{avatar.stats[key]}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
