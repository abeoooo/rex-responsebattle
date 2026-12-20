// このファイルは何をするか：
// 診断の結果画面（/result）。自分の性格タイプ（4文字）・タイプのキャラ・タイプの説明・4つの軸のスコアをカードで表示する。
// キャラ（名前・口ぐせ・イラスト）は data/characters.ts から、タイプに合わせて選ぶ。
//
// ※ レスバ（口論バトル）のことは、会場の画面でバトルが始まるまで内緒にする。
//   なので、この画面は「ただの MBTI 風の性格診断の結果」に見せる。
//   レスバ用の情報（戦い方・弱点・攻撃性・打たれ強さ）は、ここでは表示しない。
//   データ（myAvatar.profile）には入っているので、会場の画面ではそのまま使える。
//   ただし「Disstter を見る」のボタンだけは置く（待っている間に、今までのレスバを見られるようにする。ユーザーが決めた。
//   docs/decisions.md）。押すと、レスバ画面の見るだけモード（lib/browseMode.ts）を開く。
//   見ている間に会場でレスバが始まったら、自動でこの画面に戻ってきて、下の処理でレスバ画面へ移る。
// 診断はやり直さない前提なので、「もう一度診断する」ボタンは置かない。
//
// Discord でログインしている人は、名前の横に Discord のアイコンを出す。
//
// QR コードから来た人（部屋に入っている人）は、この画面を開いたときに結果を会場の画面へ送る。
// 送れなかったとき（満員・締め切り・電波が悪い）は、理由と「もう一度送る」ボタンを出す。
// 送れたあとは、1秒ごとに部屋を見に行き、会場の画面で始まったら（PC が開始を押してバトル画面を開いたら）、
// AI がレスバを作り終わるのを待たずに、PC と同じ画面（/battle）へ移る。レスバは、その画面で届くのを待つ。

"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Header from "@/components/Header";
import Screen from "@/components/Screen";
import { useGame } from "@/context/GameContext";
import { GROUP_COLORS, characterOf } from "@/data/characters";
import { fetchMe } from "@/lib/authClient";
import { AXIS_KEYS, AXIS_RULES, MAX_AXIS_SCORE, archetypeOf, strengthOf, type AxisKey } from "@/lib/diagnosis";
import { BROWSE_URL } from "@/lib/browseMode";
import { fetchRoomProgress, getJoinedRoomCode, setWatchRoomCode, submitAvatarToRoom } from "@/lib/roomClient";
import type { Avatar } from "@/types";

const WATCH_INTERVAL_MS = 1000; // 会場の画面でレスバが始まったかを見に行く間隔

// カードの色（飾りの丸・スコアのバー）
const COLORS = { circleA: "bg-sky-500", circleB: "bg-violet-500", bar: "bg-sky-400" };

/** 軸の左右の意味（バーの両端に出す） */
const AXIS_WORDS: Record<AxisKey, [string, string]> = {
  EI: ["外向", "内向"],
  SN: ["現実", "直感"],
  TF: ["論理", "感情"],
  JP: ["計画", "柔軟"],
};

/** 会場の画面へ結果を送る状況。waiting = まだ送っていない・送っている途中、sent = 送れた、failed = 送れなかった */
type SendStatus = "waiting" | "sent" | "failed";

export default function ResultPage() {
  const router = useRouter();
  const game = useGame();
  const { myAvatar, loaded } = game;
  // useGame() の関数は描画のたびに作り直されるので、最新のものを入れ物に入れておく（待つ処理を毎回やり直さないため）
  const gameRef = useRef(game);
  useEffect(() => {
    gameRef.current = game;
  });
  const [sendStatus, setSendStatus] = useState<SendStatus>("waiting");
  const [sendError, setSendError] = useState("");
  const [sendCount, setSendCount] = useState(0); // 「もう一度送る」を押した回数。増えると、下の処理がもう一度動く
  const sending = useRef(false); // 送っている途中か（二重に送らないための目印）
  const [iconUrl, setIconUrl] = useState<string | null>(null); // Discord のアイコン。ログインしていなければ null

  // Discord でログインしている人のアイコンを調べる。Discord の画像置き場のものだけを表示する
  useEffect(() => {
    let cancelled = false;
    fetchMe().then((me) => {
      const url = me.user?.iconUrl ?? "";
      if (!cancelled && url.startsWith("https://cdn.discordapp.com/")) setIconUrl(url);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // 診断結果がない（直接URLを開いた・古いデータが残っている等）ならトップへ戻す
  const ready = !!myAvatar?.profile;
  useEffect(() => {
    if (loaded && !ready) router.replace("/");
  }, [loaded, ready, router]);

  // 結果がそろったら、会場の画面へ自動で送る。QR コードから来ていない人（部屋に入っていない人）は、何もしない
  useEffect(() => {
    if (!loaded || !myAvatar?.profile || !getJoinedRoomCode() || sending.current) return;
    sending.current = true;
    trySend(myAvatar).then((error) => {
      sending.current = false;
      setSendError(error ?? "");
      setSendStatus(error ? "failed" : "sent");
    });
  }, [loaded, myAvatar, sendCount]);

  // 送れたら、会場の画面で始まるのを待つ。始まったら /battle へ（PC と同じ画面を出す）。
  // レスバがもうできていればそれを持って、まだなら出る人と最初のつぶやき（まだなら無し）だけ持って移る
  useEffect(() => {
    const code = getJoinedRoomCode();
    if (sendStatus !== "sent" || !code) return;
    let moved = false;
    const timer = setInterval(() => {
      fetchRoomProgress(code)
        .then(({ watched, pending }) => {
          if ((!watched && !pending) || moved) return;
          moved = true;
          clearInterval(timer);
          const { setAvatars, setOpening, setBattle } = gameRef.current;
          setWatchRoomCode(code); // バトル画面は、この部屋の PC の進み具合に合わせて発言を出す
          setAvatars(watched ? watched.shared.battle.avatars : pending!.avatars);
          setOpening(watched ? watched.shared.opening : pending!.opening);
          setBattle(watched ? watched.shared.battle : null);
          router.push("/battle");
        })
        .catch(() => {}); // 一時的な通信エラーは無視して、次の回でやり直す
    }, WATCH_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [sendStatus, router]);

  // 「もう一度送る」ボタン
  const retrySend = () => {
    setSendStatus("waiting");
    setSendCount((n) => n + 1);
  };

  if (!myAvatar || !ready) return null;

  return (
    <div className="min-h-dvh bg-white text-zinc-900 dark:bg-black dark:text-white">
      <Screen>
        <Header />
        <div className="space-y-1">
          <h1 className="text-2xl font-black">診断結果</h1>
          <p className="text-sm text-zinc-500">あなたの性格タイプがわかりました。</p>
        </div>
        <ResultCard avatar={myAvatar} colors={COLORS} iconUrl={iconUrl} />
        {sendStatus === "failed" ? (
          // 会場の画面へ送れなかったとき：理由と、送り直すボタン
          <div className="space-y-3 rounded-2xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950 p-4">
            <div>
              <p className="font-bold text-rose-700 dark:text-rose-200">結果を会場の画面に送れませんでした</p>
              <p className="text-sm text-rose-600 dark:text-rose-300">{sendError}</p>
            </div>
            <button
              onClick={retrySend}
              className="w-full rounded-full bg-zinc-900 py-3 font-bold text-white active:bg-zinc-700 dark:bg-white dark:text-black dark:active:bg-zinc-300"
            >
              もう一度送る
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-3 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 p-4">
            {/* 点滅する丸：まだ続きがあることを伝える */}
            <span className="relative flex size-3 shrink-0">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-sky-400 opacity-75" />
              <span className="relative inline-flex size-3 rounded-full bg-sky-400" />
            </span>
            <div>
              <p className="font-bold">
                {sendStatus === "sent" ? "結果を会場の画面に送りました" : "この画面のままお待ちください"}
              </p>
              <p className="text-sm text-zinc-500">
                {sendStatus === "sent" ? "この画面のまま、閉じずにお待ちください。" : "画面を閉じないでください。"}
              </p>
            </div>
          </div>
        )}
        {/* 待っている間に、今までのレスバを見られる入口（見るだけモード）。会場で始まったら、自動でこの画面に戻ってくる */}
        <button
          onClick={() => router.push(BROWSE_URL)}
          className="w-full rounded-2xl border border-zinc-200 bg-white p-4 text-left active:bg-zinc-100 dark:border-zinc-800 dark:bg-black dark:active:bg-zinc-900"
        >
          <span className="flex items-center justify-between gap-3">
            <span>
              <span className="block font-bold">Disstter を見る</span>
              <span className="block text-sm text-zinc-500">
                {sendStatus === "sent" ? "待っているあいだ、のぞいてみよう。始まったら自動で戻ります。" : "みんなの投稿を、のぞいてみよう。"}
              </span>
            </span>
            <span className="text-xl text-zinc-400">→</span>
          </span>
        </button>
        {/* mt-auto：注意書きを画面のいちばん下に寄せる */}
        <p className="mt-auto text-center text-xs leading-relaxed text-zinc-400 dark:text-zinc-600">
          ※この診断は MBTI をもとにした遊び用の簡易版です。正式な MBTI ではありません。
        </p>
      </Screen>
    </div>
  );
}

/** 結果を会場の画面へ送る。送れたら null、送れなかったら理由（画面に出す文章）を返す */
async function trySend(avatar: Avatar): Promise<string | null> {
  try {
    await submitAvatarToRoom(avatar); // もう送ってあるときは、何もせずに終わる
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : "エラーが発生しました";
  }
}

function ResultCard({ avatar, colors, iconUrl }: { avatar: Avatar; colors: typeof COLORS; iconUrl: string | null }) {
  const p = avatar.profile;
  const archetype = archetypeOf(p.scores);
  const character = characterOf(p.type); // タイプのキャラ。見つからないとき（タイプがおかしい）は出さない
  const [imageFailed, setImageFailed] = useState(false); // キャラの絵が読めなかったら、絵だけ隠す
  const groupColor = character ? GROUP_COLORS[character.group].hex : undefined; // キャラの型の色（飾りの丸に使う）

  return (
    <div className="overflow-hidden rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900">
      {/* 上半分：丸を重ねた飾りと、キャラの絵・大きなタイプ（4文字）・キャラの名前と口ぐせ */}
      <div className="relative flex flex-col items-center justify-center overflow-hidden px-4 pt-4 pb-5">
        <div className={`absolute -top-16 -left-10 size-48 rounded-full ${colors.circleA}`} style={groupColor ? { backgroundColor: groupColor } : undefined} />
        <div className={`absolute -right-12 -bottom-20 size-44 rounded-full ${colors.circleB}`} />
        {character && !imageFailed && (
          // public/ に置いたキャラの絵。透明な背景の PNG なので、そのまま重ねて出す
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={character.image}
            alt={character.name}
            width={512}
            height={512}
            onError={() => setImageFailed(true)}
            className="relative size-56 object-contain drop-shadow-lg"
          />
        )}
        <p className="relative text-6xl font-black tracking-wider text-zinc-900 drop-shadow-lg dark:text-white">{p.type}</p>
        <p className="relative mt-1 text-xl font-black text-zinc-900 drop-shadow-lg dark:text-white">{character?.name ?? p.archetype}</p>
        {character && <p className="relative mt-1 text-sm font-bold text-zinc-700 dark:text-zinc-300">「{character.catchphrase}」</p>}
      </div>

      {/* 下半分：タイプの説明と、4つの軸のスコア */}
      <div className="space-y-5 p-4">
        <div className="flex items-center gap-3">
          {iconUrl && (
            // Discord のアイコン。外のサイトの画像なので、Next.js の画像の仕組み（next/image）は使わず、そのまま表示する
            // eslint-disable-next-line @next/next/no-img-element
            <img src={iconUrl} alt="" className="size-14 shrink-0 rounded-full bg-zinc-200 dark:bg-zinc-800 object-cover" />
          )}
          <div className="min-w-0">
            <p className="text-lg leading-snug font-bold break-words">{avatar.name} さんのタイプ</p>
            <p className="text-sm text-zinc-500 dark:text-zinc-400">
              {p.archetype}：{archetype.description}
            </p>
          </div>
        </div>

        {/* 各軸のスコア（-9〜+9）。真ん中から、寄っている側にバーが伸びる */}
        <ul className="space-y-3">
          {AXIS_KEYS.map((axis) => (
            <AxisBar key={axis} axis={axis} score={p.scores[axis]} barColor={colors.bar} />
          ))}
        </ul>
      </div>
    </div>
  );
}

/** 1つの軸のスコアバー。例：E ━━━━┃━━ I */
function AxisBar({ axis, score, barColor }: { axis: AxisKey; score: number; barColor: string }) {
  const [left, right] = AXIS_RULES[axis].letters;
  const [leftWord, rightWord] = AXIS_WORDS[axis];
  const width = (Math.abs(score) / MAX_AXIS_SCORE) * 50; // バーの長さ（%）。|スコア| = 9 で半分の幅いっぱい
  const label = `${score > 0 ? left : right}・${strengthOf(score)}`;

  return (
    <li className="space-y-1">
      <div className="flex justify-between text-xs text-zinc-500">
        <span className={score > 0 ? "font-bold text-zinc-900 dark:text-white" : ""}>
          {left} {leftWord}
        </span>
        <span className="text-zinc-500 dark:text-zinc-400">{label}</span>
        <span className={score < 0 ? "font-bold text-zinc-900 dark:text-white" : ""}>
          {rightWord} {right}
        </span>
      </div>
      <div className="relative h-2 rounded-full bg-zinc-200 dark:bg-zinc-800">
        {/* プラスなら左（E/S/T/J）へ、マイナスなら右（I/N/F/P）へ伸ばす */}
        <div
          className={`absolute inset-y-0 rounded-full ${barColor}`}
          style={score > 0 ? { right: "50%", width: `${width}%` } : { left: "50%", width: `${width}%` }}
        />
        <div className="absolute inset-y-[-2px] left-1/2 w-px bg-zinc-500" />
      </div>
    </li>
  );
}
