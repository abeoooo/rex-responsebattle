// このファイルは何をするか：
// PC の待機画面（/host）。会場のスクリーンに映す画面。
// 1. 開くと部屋ができて、スマホ用の入口（QR コード）が出る。
//    Discord で「/タイプ診断 コード:部屋コード」を打つと、QR がそのチャンネルを開くものに切り替わる
// 2. スマホで診断を終えた人の結果（タイプ）が、右側に順に並ぶ（2秒ごとに更新、最大4人）。
//    Discord でログインして参加した人は、Discord の名前とアイコンで表示する
// 3. 開始ボタンを押すと、バトル画面（/battle）へ進む
//
// この画面だけは PC の横長の画面が前提（ほかの画面はスマホ縦）。
//
// ※ レスバ（口論バトル）のことは、バトルが始まるまで内緒にする。
//   なので、この画面は「みんなの性格診断の結果が集まる画面」に見せる。
//   画面に出す文言に「分身」「レスバ」「バトル」「対戦」などを入れないこと。
//   レスバ用の情報（論理力・煽り力などのステータス、戦い方、弱点）も、ここでは表示しない。

"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import { useGame } from "@/context/GameContext";
import { createRoom, fetchRoom, startRoom } from "@/lib/roomClient";
import { AXIS_KEYS, AXIS_RULES, MAX_AXIS_SCORE, archetypeOf, type AxisKey } from "@/lib/diagnosis";
import { MIN_PLAYERS_TO_START, canStart, pickFighters, type Participant, type Room, type RoomUser } from "@/lib/roomRules";

const POLL_INTERVAL_MS = 2000; // 参加者の一覧を更新する間隔
const HOST_ROOM_KEY = "rex-host-room-code"; // 再読み込みしても同じ部屋を使えるように、部屋コードを覚えておく
const QR_SIZE_PX = 320; // QR コードの大きさ。会場の後ろの席からでも読めるように大きめにする

/** 軸の左右の意味（バーの両端に出す） */
const AXIS_WORDS: Record<AxisKey, [string, string]> = {
  EI: ["外向", "内向"],
  SN: ["現実", "直感"],
  TF: ["論理", "感情"],
  JP: ["計画", "柔軟"],
};
// 開始ボタンの文言。レスバだとばれないように、診断の続きに見える言葉にしている
const START_LABEL = "相性診断をはじめる";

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

  // QR コードにする URL。このサイトの入口（/join）を開く
  const qrUrl = joinUrl;

  // QR コードにする URL が決まったら（変わったら）、QR コードを描く
  useEffect(() => {
    if (!qrUrl || !qrCanvas.current) return;
    QRCode.toCanvas(qrCanvas.current, qrUrl, { width: QR_SIZE_PX, margin: 2 }).catch(() => {
      setError("QR コードを作れませんでした。下の URL をスマホで開いてください。");
    });
  }, [qrUrl]);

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

  /** 開始ボタン：部屋を「始まった」にして、対戦する2体を決めてバトル画面へ（ここで初めてレスバだと明かす） */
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
  const diagnosing = room?.diagnosing ?? []; // いま診断している途中の人
  const maxPlayers = room?.maxPlayers ?? 4;

  return (
    <main className="flex min-h-dvh flex-col gap-8 bg-black px-10 py-8 text-white">
      <header className="flex items-end justify-between">
        <div>
          <p className="text-sm font-bold tracking-widest text-zinc-500">MBTI風 性格診断</p>
          <h1 className="text-5xl font-black">みんなのタイプ</h1>
        </div>
        <div className="text-right">
          <p className="text-2xl font-bold text-zinc-400">
            <span className="text-5xl font-black text-white">{participants.length}</span> / {maxPlayers} 人
          </p>
          {diagnosing.length > 0 && <p className="animate-pulse text-sm font-bold text-sky-400">診断中：{diagnosing.length}人</p>}
        </div>
      </header>

      {error && <p className="rounded-xl bg-rose-950 px-5 py-3 font-bold text-rose-200">{error}</p>}

      <div className="grid flex-1 grid-cols-1 gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        {/* 左：スマホ用の入口 */}
        <section className="flex flex-col items-center justify-center gap-5 rounded-3xl border border-zinc-800 bg-zinc-900 p-8 text-center">
          <p className="text-xl font-bold">スマホで読み取って診断しよう</p>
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

        {/* 右：参加者の一覧。診断が終わった人 → 診断中の人 → 空いている席（点線）の順に並べる */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {Array.from({ length: maxPlayers }, (_, i) => {
            const user = diagnosing[i - participants.length];
            if (!participants[i] && user) return <DiagnosingCard key={`diagnosing-${i}`} user={user} />;
            return <ParticipantCard key={participants[i]?.id ?? `empty-${i}`} index={i} participant={participants[i]} />;
          })}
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
              : "準備OK！"}
          </p>
          <button
            onClick={start}
            disabled={!room || !canStart(room) || starting}
            className="rounded-full bg-white px-12 py-5 text-2xl font-black text-black disabled:opacity-30"
          >
            {starting ? "準備中…" : START_LABEL}
          </button>
        </div>
      </footer>
    </main>
  );
}

/** Discord のアイコンの URL か（それ以外の場所の画像は表示しない） */
const isDiscordIcon = (url: string) => url.startsWith("https://cdn.discordapp.com/");

/** 診断している途中の人のカード。名前とアイコンだけを出して、「診断中」と表示する */
function DiagnosingCard({ user }: { user: RoomUser }) {
  return (
    <div className="flex min-h-40 flex-col justify-center gap-4 rounded-3xl border-2 border-dashed border-sky-800 bg-zinc-950 p-6">
      <div className="flex items-center gap-3">
        {isDiscordIcon(user.iconUrl) ? (
          // Discord のアイコン。外のサイトの画像なので、Next.js の画像の仕組み（next/image）は使わず、そのまま表示する
          // eslint-disable-next-line @next/next/no-img-element
          <img src={user.iconUrl} alt="" className="size-12 shrink-0 rounded-full bg-zinc-800 object-cover" />
        ) : (
          <span className="size-12 shrink-0 rounded-full bg-zinc-800" />
        )}
        <p className="min-w-0 flex-1 truncate text-2xl font-black">{user.name}</p>
      </div>
      <p className="flex items-center gap-2 font-bold text-sky-400">
        {/* 点滅する丸：いま診断している途中だと伝える */}
        <span className="relative flex size-3 shrink-0">
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-sky-400 opacity-75" />
          <span className="relative inline-flex size-3 rounded-full bg-sky-400" />
        </span>
        診断中…
      </p>
    </div>
  );
}

/** 参加者1人分のカード。participant がなければ「空いている席」を表示する */
function ParticipantCard({ index, participant }: { index: number; participant?: Participant }) {
  if (!participant) {
    return (
      <div className="flex min-h-40 items-center justify-center rounded-3xl border-2 border-dashed border-zinc-800 text-zinc-600">
        <p className="animate-pulse font-bold">参加を待っています…</p>
      </div>
    );
  }

  const { avatar, user } = participant;
  const { profile } = avatar;
  const archetype = archetypeOf(profile.scores);
  return (
    <div className="flex min-h-40 flex-col justify-center gap-5 rounded-3xl border border-zinc-800 bg-zinc-900 p-6">
      <div className="flex items-center gap-3">
        {user && isDiscordIcon(user.iconUrl) ? (
          // Discord のアイコン。外のサイトの画像なので、Next.js の画像の仕組み（next/image）は使わず、そのまま表示する
          // eslint-disable-next-line @next/next/no-img-element
          <img src={user.iconUrl} alt="" className="size-12 shrink-0 rounded-full bg-zinc-800 object-cover" />
        ) : (
          <span className={`flex size-12 shrink-0 items-center justify-center rounded-full text-xl font-black ${SLOT_COLORS[index % SLOT_COLORS.length]}`}>
            {index + 1}
          </span>
        )}
        <p className="min-w-0 flex-1 truncate text-2xl font-black">{avatar.name}</p>
        {/* タイプ（4文字）。例：ENTP */}
        <p className="shrink-0 text-4xl font-black tracking-wider">{profile.type}</p>
      </div>
      <p className="text-zinc-300">
        <span className="font-bold text-white">{profile.archetype}</span>：{archetype.description}
      </p>
      <ul className="grid grid-cols-2 gap-x-5 gap-y-3">
        {AXIS_KEYS.map((axis) => (
          <AxisBar key={axis} axis={axis} score={profile.scores[axis]} />
        ))}
      </ul>
    </div>
  );
}

/** 1つの軸のスコアバー。真ん中から、寄っている側に伸びる。例：E 外向 ━━┃   内向 I */
function AxisBar({ axis, score }: { axis: AxisKey; score: number }) {
  const [left, right] = AXIS_RULES[axis].letters;
  const [leftWord, rightWord] = AXIS_WORDS[axis];
  const width = Math.min(50, (Math.abs(score) / MAX_AXIS_SCORE) * 50); // バーの長さ（%）。半分の幅が最大

  return (
    <li className="space-y-1">
      <div className="flex justify-between text-xs text-zinc-500">
        <span className={score > 0 ? "font-bold text-white" : ""}>
          {left} {leftWord}
        </span>
        <span className={score < 0 ? "font-bold text-white" : ""}>
          {rightWord} {right}
        </span>
      </div>
      <div className="relative h-2 rounded-full bg-zinc-800">
        <div
          className="absolute inset-y-0 rounded-full bg-white"
          style={score > 0 ? { right: "50%", width: `${width}%` } : { left: "50%", width: `${width}%` }}
        />
        <div className="absolute inset-y-[-2px] left-1/2 w-px bg-zinc-500" />
      </div>
    </li>
  );
}
