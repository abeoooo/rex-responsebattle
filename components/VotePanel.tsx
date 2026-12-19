// このファイルは何をするか：
// レスバのあとの「投票」の部品を置く（勝敗は票で決める。ルールは lib/vote.ts）。
//   useRoomVote … 部屋の投票の様子を1秒ごとに見に行くフック。締め切るか、投票しないとわかったら止まる
//   VotePanel   … 投票の欄。残り時間・入った票の数・候補の一覧を出す
//                 スマホ：押して投票する（自分の分身には入れられない。締め切るまでは入れ直せる）
//                 PC  ：見せるだけ。「今すぐ結果発表」ボタンと、観客用の QR コードを出す
// 使っている場所：バトル画面（スレッドのいちばん下。読み返しながら投票できる）と、勝敗画面（/winner。あとから来た人用）

"use client";

import { useEffect, useState } from "react";
import Button from "@/components/Button";
import QrCode from "@/components/QrCode";
import UserIcon from "@/components/UserIcon";
import { PLAYER_HANDLES } from "@/lib/players";
import { closeVote, fetchVote, sendVote, type VoteView } from "@/lib/roomClient";
import type { Avatar, Battle, PlayerIndex } from "@/types";

// プレイヤー1 = 赤、2 = 青、3 = 緑、4 = 紫（バトル画面と同じ順番）
const PLAYER_TONES = ["bg-rose-500", "bg-sky-500", "bg-emerald-500", "bg-violet-500"] as const;
const VOTE_POLL_MS = 1000; // 投票の様子を見に行く間隔
const MAX_POLL_FAILURES = 5; // 続けてこの回数つながらなかったら、投票をあきらめる（残りHPで結果を出す）
const QR_SIZE_PX = 160; // PC に出す、観客用の QR コードの大きさ

/** 丸いアイコン（バトル画面と同じアイコン画像。画像がなければ名前の1文字目） */
function Icon({ name, player }: { name: string; player: PlayerIndex }) {
  return <UserIcon handle={PLAYER_HANDLES[player]} icon={name.slice(0, 1)} color={PLAYER_TONES[player]} size={48} textClass="text-xl" />;
}

/** 同じ分身か（スマホで、自分の分身に投票できないようにするため） */
const isSameAvatar = (a: Avatar | null, b: Avatar) =>
  !!a && a.name === b.name && a.type === b.type && JSON.stringify(a.stats) === JSON.stringify(b.stats);

/**
 * 投票の様子。
 *   none    … 投票しない（部屋のレスバではない・部屋につながらない）→ 残りHPで結果を出す
 *   loading … 最初の様子を読んでいるところ
 *   open    … 投票中
 *   closed  … 締め切った（票の数がそろっている）
 */
export type VoteState = { phase: "none" } | { phase: "loading" } | { phase: "open"; view: VoteView } | { phase: "closed"; view: VoteView };

/** 部屋の投票を見張る。締め切るか、投票しないとわかったら止まる。ready（端末のデータを読み終えた）までは待つ */
export function useRoomVote(ready: boolean, roomCode: string | null, opening: string | null) {
  const [state, setState] = useState<VoteState>({ phase: "loading" });
  const [reload, setReload] = useState(0); // 増やすと、すぐ読み直す（投票した・締め切ったあと）

  useEffect(() => {
    if (!ready || !roomCode) return;
    let stopped = false;
    let failures = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = async () => {
      try {
        const view = await fetchVote(roomCode);
        if (stopped) return;
        failures = 0;
        // 部屋にレスバがない・この端末が見ているレスバと違う（前の部屋のコードが残っていた など）→ 投票しない
        if (!view || view.opening !== opening?.trim()) {
          setState({ phase: "none" });
          return;
        }
        if (view.closed && view.counts) {
          setState({ phase: "closed", view });
          return;
        }
        setState({ phase: "open", view });
      } catch {
        if (stopped) return;
        failures += 1;
        if (failures >= MAX_POLL_FAILURES) {
          setState((s) => (s.phase === "closed" ? s : { phase: "none" }));
          return;
        }
      }
      timer = setTimeout(check, VOTE_POLL_MS);
    };
    check();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [ready, roomCode, opening, reload]);

  // 部屋のレスバではない（部屋コードがない）ときは、見に行かずに「投票しない」
  const none: VoteState = { phase: "none" };
  return { state: ready && !roomCode ? none : state, refresh: () => setReload((n) => n + 1) };
}

/** 投票の欄 */
export function VotePanel({
  battle,
  view,
  roomCode,
  isWatcher,
  myAvatar,
  onChange,
  qrClassName = "",
}: {
  qrClassName?: string; // PC の観客用 QR コードの枠に足す見た目（例：右の列に QR があるバトル画面では "lg:hidden"）
  battle: Battle;
  view: VoteView;
  roomCode: string;
  isWatcher: boolean;
  myAvatar: Avatar | null;
  onChange: () => void;
}) {
  const { avatars, turns } = battle;
  const [picked, setPicked] = useState<number | null>(null); // 押したけれど、まだサーバーに届いていない票
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  // 残り時間の表示を、少しずつ進める
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, []);

  const secondsLeft = view.closesAt === null ? null : Math.max(0, Math.ceil((view.closesAt - now) / 1000));
  const myChoice = picked ?? view.myChoice;

  const vote = async (p: number) => {
    setPicked(p);
    setSending(true);
    setError(null);
    try {
      await sendVote(roomCode, p);
      onChange();
    } catch (e) {
      setPicked(null);
      setError(e instanceof Error ? e.message : "投票できませんでした");
      onChange(); // 締め切られていたときは、結果に切り替わる
    } finally {
      setSending(false);
    }
  };

  const closeNow = async () => {
    setSending(true);
    setError(null);
    try {
      await closeVote(roomCode);
      onChange();
    } catch (e) {
      setError(e instanceof Error ? e.message : "締め切れませんでした");
      setSending(false);
    }
  };

  return (
    <>
      <div className="border-b border-zinc-800 pb-3">
        <p className="text-lg font-black">🗳️ どっちが勝った？</p>
        <p className="mt-1 text-sm text-zinc-400">
          {isWatcher ? "勝ったと思う人に投票してね。締め切るまでは選び直せます。" : "スマホで、勝ったと思う人に投票してね。"}
        </p>
      </div>

      {/* 残り時間と、入った票の数（誰に何票かは、締め切るまで内緒） */}
      <div className="flex items-end justify-between rounded-2xl border border-zinc-800 px-5 py-4">
        <div>
          <p className="text-xs font-bold text-zinc-500">締め切りまで</p>
          <p className="text-4xl font-black tabular-nums">{secondsLeft === null ? "—" : `${secondsLeft}秒`}</p>
        </div>
        <div className="text-right">
          <p className="text-xs font-bold text-zinc-500">入った票</p>
          <p className="text-4xl font-black tabular-nums text-amber-400">{view.total}</p>
        </div>
      </div>

      <div className="flex flex-col gap-3">
        {avatars.map((avatar, i) => {
          const p = i as PlayerIndex;
          const lastLine = turns.filter((t) => t.speaker === p).at(-1)?.text ?? "";
          const mine = isWatcher && isSameAvatar(myAvatar, avatar); // 自分の分身
          const chosen = myChoice === p;
          const card = (
            <>
              <Icon name={avatar.name} player={p} />
              <div className="min-w-0 flex-1 text-left">
                <p className="truncate">
                  <span className="font-bold">{avatar.name}</span>
                  <span className="ml-1 text-sm text-zinc-500">{avatar.type}</span>
                </p>
                <p className="mt-0.5 line-clamp-2 text-sm text-zinc-400">{lastLine}</p>
              </div>
              {isWatcher && (
                <span className={`shrink-0 text-sm font-bold ${chosen ? "text-sky-400" : "text-zinc-600"}`}>
                  {mine ? "あなた" : chosen ? "✓ 投票済み" : ""}
                </span>
              )}
            </>
          );
          // PC は見せるだけ。スマホは押して投票する
          return isWatcher ? (
            <button
              key={p}
              onClick={() => vote(p)}
              disabled={mine || sending}
              className={`flex items-center gap-3 rounded-2xl border-2 p-3 transition ${
                chosen ? "border-sky-400 bg-sky-500/15" : "border-zinc-800 active:bg-zinc-900"
              } ${mine ? "opacity-40" : ""}`}
            >
              {card}
            </button>
          ) : (
            <div key={p} className="flex items-center gap-3 rounded-2xl border border-zinc-800 p-3">
              {card}
            </div>
          );
        })}
      </div>

      {error && <p className="text-center text-sm font-bold text-rose-400">{error}</p>}

      {isWatcher ? (
        <p className="text-center text-sm text-zinc-500">
          {myChoice === null ? "まだ投票していません" : "投票しました。結果発表を待ってね"}
        </p>
      ) : (
        <>
          {/* PC：観客が投票しに来られるように、見るだけの入口の QR コードを出す */}
          <div className={`flex items-center gap-4 rounded-2xl border border-zinc-800 p-4 ${qrClassName}`}>
            <QrCode url={`${window.location.origin}/watch?room=${roomCode}`} size={QR_SIZE_PX} label="投票用の QR コード" />
            <p className="text-sm leading-relaxed text-zinc-400">
              見ていた人も投票できます。
              <br />
              スマホでこの QR コードを読み取ってね
            </p>
          </div>
          <Button onClick={closeNow} disabled={sending}>
            今すぐ結果発表
          </Button>
        </>
      )}
    </>
  );
}
