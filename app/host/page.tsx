// このファイルは何をするか：
// PC の待機画面（/host）。会場のスクリーンに映す画面。
// 1. 開くと部屋ができて、スマホ用の入口（QR コード）が出る
// 2. スマホで診断を終えた人の結果（タイプ）が、右側に順に並ぶ（2秒ごとに更新、最大4人）。
//    Discord でログインして参加した人は、Discord の名前とアイコンで表示する
// 3. 「前に診断した人を呼ぶ」で、前に診断した人の結果を、空いている席に入れられる（その場に人が足りないとき用）
// 4. 開始ボタンを押すと、バトル画面（/battle）へ進む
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
import { callPastPerson, createRoom, fetchPastPeople, fetchRoom, removePastPerson, startRoom } from "@/lib/roomClient";
import { AXIS_KEYS, AXIS_RULES, MAX_AXIS_SCORE, archetypeOf, type AxisKey } from "@/lib/diagnosis";
import {
  MIN_PLAYERS_TO_START,
  canStart,
  pickFighters,
  searchPastPeople,
  type Participant,
  type PastPerson,
  type Room,
  type RoomUser,
} from "@/lib/roomRules";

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
// 開始ボタンの文言。レスバだとばれないように、この先に何があるかを言わない言葉にしている
const START_LABEL = "次へ";

// 参加者ごとの色。会場の画面は遠くから見るので、白い背景の上でもはっきり見える濃いめの色にしている
//   badge … アイコンがない人の番号の丸 / text … タイプ（4文字）の文字 / bar … スコアのバー
const SLOT_STYLES = [
  { badge: "bg-rose-500 text-white", text: "text-rose-600", bar: "bg-rose-500" },
  { badge: "bg-sky-500 text-white", text: "text-sky-600", bar: "bg-sky-500" },
  { badge: "bg-emerald-500 text-white", text: "text-emerald-600", bar: "bg-emerald-500" },
  { badge: "bg-violet-500 text-white", text: "text-violet-600", bar: "bg-violet-500" },
];

const errorMessage = (e: unknown) => (e instanceof Error ? e.message : "エラーが発生しました");

export default function HostPage() {
  const router = useRouter();
  const { setAvatars, setBattle } = useGame();
  const [room, setRoom] = useState<Room | null>(null);
  const [joinUrl, setJoinUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  // 「前に診断した人を呼ぶ」の一覧。null = 閉じている、"loading" = 読み込み中
  const [pastPeople, setPastPeople] = useState<PastPerson[] | "loading" | null>(null);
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

  /** 「前に診断した人を呼ぶ」の一覧を開く */
  const openPastPeople = async () => {
    if (!room) return;
    setError(null);
    setPastPeople("loading");
    try {
      setPastPeople(await fetchPastPeople(room.code));
    } catch (e) {
      setPastPeople(null);
      setError(errorMessage(e));
    }
  };

  /** 一覧から1人選んで、この部屋に呼ぶ。呼んだ人は一覧から消す */
  const callPerson = async (person: PastPerson) => {
    if (!room) return;
    setError(null);
    try {
      const next = await callPastPerson(room.code, person.id);
      setRoom(next);
      // 満員になったら一覧を閉じる。まだ空きがあれば、続けて呼べるように開いたままにする
      setPastPeople((list) =>
        next.participants.length >= next.maxPlayers || !Array.isArray(list) ? null : list.filter((p) => p.id !== person.id),
      );
    } catch (e) {
      setPastPeople(null);
      setError(errorMessage(e));
    }
  };

  /** 呼んだ人を、部屋から外す */
  const removePerson = async (participantId: string) => {
    if (!room) return;
    setError(null);
    try {
      setRoom(await removePastPerson(room.code, participantId));
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const participants = room?.participants ?? [];
  const diagnosing = room?.diagnosing ?? []; // いま診断している途中の人
  const maxPlayers = room?.maxPlayers ?? 4;

  return (
    <main className="flex min-h-dvh flex-col gap-8 bg-zinc-100 px-10 py-8 text-zinc-900">
      <header className="flex items-end justify-between">
        <div>
          <p className="text-lg font-bold tracking-widest text-zinc-600">MBTI風 性格診断</p>
          <h1 className="text-5xl font-black">みんなのタイプ</h1>
        </div>
        <div className="text-right">
          <p className="text-3xl font-bold text-zinc-700">
            <span className="text-6xl font-black text-zinc-900">{participants.length}</span> / {maxPlayers} 人
          </p>
          {diagnosing.length > 0 && <p className="text-xl font-bold text-amber-600">診断中：{diagnosing.length}人</p>}
        </div>
      </header>

      {error && <p className="rounded-xl border-2 border-rose-300 bg-rose-100 px-5 py-3 text-xl font-bold text-rose-800">{error}</p>}

      <div className="grid flex-1 grid-cols-1 gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        {/* 左：スマホ用の入口 */}
        <section className="flex flex-col items-center justify-center gap-5 rounded-3xl border-2 border-zinc-300 bg-white p-8 text-center">
          <p className="text-2xl font-black 2xl:text-3xl">スマホで読み取って診断しよう</p>
          {/* QR コード。まわりに白い余白がないと読み取りにくいので、白い枠の中に描く */}
          <div className="rounded-2xl border-2 border-zinc-200 bg-white p-2">
            {/* 画面の高さが低い PC では、はみ出さないように小さく表示する（style の大きさは、見た目だけを変える） */}
            <canvas
              ref={qrCanvas}
              width={QR_SIZE_PX}
              height={QR_SIZE_PX}
              style={{ width: `min(${QR_SIZE_PX}px, 36vh)`, height: `min(${QR_SIZE_PX}px, 36vh)` }}
              aria-label="参加用の QR コード"
            />
          </div>
          <div>
            <p className="text-lg font-bold text-zinc-600">部屋コード</p>
            <p className="font-mono text-6xl font-black tracking-[0.2em]">{room?.code ?? "····"}</p>
          </div>
          <p className="font-mono text-base break-all text-zinc-600">{joinUrl}</p>
        </section>

        {/* 右：参加者の一覧。診断が終わった人 → 診断中の人 → 空いている席（点線）の順に並べる */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {Array.from({ length: maxPlayers }, (_, i) => {
            const user = diagnosing[i - participants.length];
            if (!participants[i] && user) return <DiagnosingCard key={`diagnosing-${i}`} user={user} />;
            return (
              <ParticipantCard
                key={participants[i]?.id ?? `empty-${i}`}
                index={i}
                participant={participants[i]}
                onRemove={removePerson}
              />
            );
          })}
        </section>
      </div>

      {/* いちばん下に貼り付ける。画面が小さくて中身がはみ出しても、開始ボタンはいつも見える */}
      <footer className="sticky bottom-0 -mx-10 -mb-8 flex items-center justify-between gap-6 bg-zinc-100 px-10 py-5">
        <div className="flex items-center gap-3">
          <button onClick={() => openRoom(true)} className="rounded-full border-2 border-zinc-400 bg-white px-6 py-3 text-base font-bold text-zinc-900">
            新しい部屋を作り直す
          </button>
          <button
            onClick={openPastPeople}
            disabled={!room || !waiting || participants.length >= maxPlayers}
            className="rounded-full border-2 border-zinc-400 bg-white px-6 py-3 text-base font-bold text-zinc-900 disabled:opacity-30"
          >
            前に診断した人を呼ぶ
          </button>
        </div>
        <div className="flex items-center gap-5">
          <p className={`text-2xl font-bold ${participants.length < MIN_PLAYERS_TO_START ? "text-zinc-700" : "text-emerald-600"}`}>
            {participants.length < MIN_PLAYERS_TO_START
              ? `${MIN_PLAYERS_TO_START}人そろうと次へ進めます`
              : "準備OK！"}
          </p>
          <button
            onClick={start}
            disabled={!room || !canStart(room) || starting}
            className="rounded-full bg-zinc-900 px-12 py-5 text-2xl font-black text-white disabled:opacity-30"
          >
            {starting ? "準備中…" : START_LABEL}
          </button>
        </div>
      </footer>

      {pastPeople && <PastPeopleDialog people={pastPeople} onPick={callPerson} onClose={() => setPastPeople(null)} />}
    </main>
  );
}

/** 「前に診断した人を呼ぶ」の一覧。画面の上に重ねて出す。名前を押すと、その人が空いている席に入る。上の欄で検索できる */
function PastPeopleDialog({
  people,
  onPick,
  onClose,
}: {
  people: PastPerson[] | "loading";
  onPick: (person: PastPerson) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState(""); // 検索の欄に入れた言葉
  const found = people === "loading" ? [] : searchPastPeople(people, query);

  return (
    // 外側の暗いところを押すと閉じる
    <div className="fixed inset-0 z-10 flex items-center justify-center bg-black/50 p-8" onClick={onClose}>
      <div
        role="dialog"
        aria-label="前に診断した人"
        className="flex max-h-full w-full max-w-3xl flex-col gap-5 rounded-3xl border-2 border-zinc-300 bg-white p-8"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-3xl font-black">前に診断した人</h2>
            <p className="text-lg text-zinc-600">押すと、空いている席に入ります</p>
          </div>
          <button onClick={onClose} className="rounded-full border-2 border-zinc-400 bg-white px-6 py-3 text-lg font-bold text-zinc-900">
            閉じる
          </button>
        </div>

        {/* 検索の欄。名前・タイプ（ENTP など）・キャラの型で探せる。開いたらすぐ打てるようにしている */}
        {people !== "loading" && people.length > 0 && (
          <div className="flex items-center gap-4">
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="名前やタイプでさがす"
              aria-label="前に診断した人をさがす"
              autoFocus
              className="min-w-0 flex-1 rounded-full border-2 border-zinc-400 bg-white px-6 py-3 text-xl font-bold text-zinc-900 placeholder:text-zinc-500 focus:border-zinc-900 focus:outline-none"
            />
            <p className="shrink-0 text-lg font-bold text-zinc-600">
              {found.length} / {people.length} 人
            </p>
          </div>
        )}

        {people === "loading" ? (
          <p className="py-10 text-center text-2xl font-bold text-zinc-600">読み込み中…</p>
        ) : people.length === 0 ? (
          <p className="py-10 text-center text-2xl font-bold text-zinc-600">呼べる人が、まだいません</p>
        ) : found.length === 0 ? (
          <p className="py-10 text-center text-2xl font-bold text-zinc-600">「{query.trim()}」に当てはまる人はいません</p>
        ) : (
          <ul className="grid grid-cols-1 gap-3 overflow-y-auto sm:grid-cols-2">
            {found.map((person) => (
              <li key={person.id}>
                <button
                  onClick={() => {
                    setQuery(""); // 呼んだら検索の欄を空に戻す（残したままだと「当てはまる人はいません」と出て分かりにくい）
                    onPick(person);
                  }}
                  className="flex w-full items-center gap-4 rounded-2xl border-2 border-zinc-300 bg-zinc-50 p-4 text-left hover:border-zinc-900"
                >
                  {isDiscordIcon(person.iconUrl) ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={person.iconUrl} alt="" className="size-14 shrink-0 rounded-full bg-zinc-300 object-cover" />
                  ) : (
                    <span className="size-14 shrink-0 rounded-full bg-zinc-300" />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-2xl font-black">{person.name}</span>
                    <span className="block truncate text-lg text-zinc-600">
                      <span className="font-black tracking-wider text-zinc-900">{person.type}</span> {person.archetype}・{formatDay(person.joinedAt)}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/** 診断した日を「12/19」の形にする */
const formatDay = (ms: number) => {
  const date = new Date(ms);
  return `${date.getMonth() + 1}/${date.getDate()}`;
};

/** Discord のアイコンの URL か（それ以外の場所の画像は表示しない） */
const isDiscordIcon = (url: string) => url.startsWith("https://cdn.discordapp.com/");

/** 診断している途中の人のカード。名前とアイコンだけを出して、「診断中」と表示する */
function DiagnosingCard({ user }: { user: RoomUser }) {
  return (
    <div className="flex min-h-40 flex-col justify-center gap-5 rounded-3xl border-2 border-dashed border-amber-500 bg-amber-50 p-7">
      <div className="flex items-center gap-4">
        {isDiscordIcon(user.iconUrl) ? (
          // Discord のアイコン。外のサイトの画像なので、Next.js の画像の仕組み（next/image）は使わず、そのまま表示する
          // eslint-disable-next-line @next/next/no-img-element
          <img src={user.iconUrl} alt="" className="size-14 shrink-0 rounded-full bg-zinc-300 object-cover 2xl:size-16" />
        ) : (
          <span className="size-14 shrink-0 rounded-full bg-zinc-300 2xl:size-16" />
        )}
        <p className="min-w-0 flex-1 truncate text-2xl font-black 2xl:text-3xl">{user.name}</p>
      </div>
      <p className="flex items-center gap-3 text-2xl font-black text-amber-600">
        {/* 点滅する丸：いま診断している途中だと伝える */}
        <span className="relative flex size-4 shrink-0">
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-amber-500 opacity-75" />
          <span className="relative inline-flex size-4 rounded-full bg-amber-500" />
        </span>
        診断中…
      </p>
    </div>
  );
}

/** 参加者1人分のカード。participant がなければ「空いている席」を表示する。onRemove は、呼んだ人を外すときに呼ぶ */
function ParticipantCard({
  index,
  participant,
  onRemove,
}: {
  index: number;
  participant?: Participant;
  onRemove: (participantId: string) => void;
}) {
  if (!participant) {
    return (
      <div className="flex min-h-40 items-center justify-center rounded-3xl border-2 border-dashed border-zinc-400 text-zinc-600">
        <p className="text-2xl font-bold">参加を待っています…</p>
      </div>
    );
  }

  const { avatar, user } = participant;
  const { profile } = avatar;
  const archetype = archetypeOf(profile.scores);
  const style = SLOT_STYLES[index % SLOT_STYLES.length];
  return (
    <div className="flex min-h-40 flex-col justify-center gap-5 rounded-3xl border-2 border-zinc-300 bg-white p-7">
      {/* 1行目：アイコンと名前（名前が長くても切れにくいように、タイプとは行を分けている） */}
      <div className="flex items-center gap-4">
        {user && isDiscordIcon(user.iconUrl) ? (
          // Discord のアイコン。外のサイトの画像なので、Next.js の画像の仕組み（next/image）は使わず、そのまま表示する
          // eslint-disable-next-line @next/next/no-img-element
          <img src={user.iconUrl} alt="" className="size-14 shrink-0 rounded-full bg-zinc-300 object-cover 2xl:size-16" />
        ) : (
          <span className={`flex size-14 shrink-0 items-center justify-center rounded-full text-2xl font-black 2xl:size-16 ${style.badge}`}>
            {index + 1}
          </span>
        )}
        <p className="min-w-0 flex-1 truncate text-2xl font-black 2xl:text-3xl">{avatar.name}</p>
        {/* 呼んだ人には印を付けて、外せるようにする（その場で診断した人には出さない） */}
        {participant.past && (
          <>
            <span className="shrink-0 rounded-full bg-zinc-200 px-3 py-1 text-base font-bold text-zinc-700">前の結果</span>
            <button
              onClick={() => onRemove(participant.id)}
              className="shrink-0 rounded-full border-2 border-zinc-400 px-4 py-1 text-base font-bold text-zinc-900 hover:border-zinc-900"
            >
              外す
            </button>
          </>
        )}
      </div>
      {/* 2行目：タイプ（4文字。例：ENTP）と、その説明 */}
      <div className="flex items-center gap-4">
        <p className={`shrink-0 text-4xl font-black tracking-wider 2xl:text-5xl ${style.text}`}>{profile.type}</p>
        <p className="min-w-0 text-lg leading-snug text-zinc-800 2xl:text-xl">
          <span className={`font-black ${style.text}`}>{profile.archetype}</span>：{archetype.description}
        </p>
      </div>
      <ul className="grid grid-cols-2 gap-x-6 gap-y-3 2xl:gap-y-4">
        {AXIS_KEYS.map((axis) => (
          <AxisBar key={axis} axis={axis} score={profile.scores[axis]} barColor={style.bar} />
        ))}
      </ul>
    </div>
  );
}

/** 1つの軸のスコアバー。真ん中から、寄っている側に伸びる。例：E 外向 ━━┃   内向 I */
function AxisBar({ axis, score, barColor }: { axis: AxisKey; score: number; barColor: string }) {
  const [left, right] = AXIS_RULES[axis].letters;
  const [leftWord, rightWord] = AXIS_WORDS[axis];
  const width = Math.min(50, (Math.abs(score) / MAX_AXIS_SCORE) * 50); // バーの長さ（%）。半分の幅が最大

  return (
    <li className="space-y-1">
      {/* 寄っている側は黒い太字、反対側は少しうすくする（うすくしすぎると、遠くから読めない） */}
      <div className="flex justify-between text-base text-zinc-500 2xl:text-lg">
        <span className={score > 0 ? "font-black text-zinc-900" : ""}>
          {left} {leftWord}
        </span>
        <span className={score < 0 ? "font-black text-zinc-900" : ""}>
          {rightWord} {right}
        </span>
      </div>
      <div className="relative h-3 rounded-full bg-zinc-200">
        <div
          className={`absolute inset-y-0 rounded-full ${barColor}`}
          style={score > 0 ? { right: "50%", width: `${width}%` } : { left: "50%", width: `${width}%` }}
        />
        <div className="absolute inset-y-[-3px] left-1/2 w-0.5 bg-zinc-500" />
      </div>
    </li>
  );
}
