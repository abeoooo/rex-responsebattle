// このファイルは何をするか：
// 勝敗表示画面（/winner）。バトル画面と同じ黒背景で、SNSの投稿スレッド風に結果を見せる。
//
// PC の待機画面から始めたレスバ（部屋のレスバ）は、結果の前に「投票」をする。勝敗はみんなの票で決める（ルールは lib/vote.ts）。
//   投票中 … スマホ：勝ったと思う人を押して投票する（自分の分身には入れられない。締め切るまでは入れ直せる）
//           PC  ：入った票の数と残り時間、観客が投票しに来られる QR コード、「今すぐ結果発表」ボタンを出す
//           締め切りは、最後の発言が出てから40秒後。誰に何票入ったかは、締め切るまで内緒
//   締め切ったら … どの端末も、下の結果を出す
// 部屋を使わずに遊んだとき（1台のスマホ・見本のバトル）は、投票なしで、今までどおり残りHPで決める。
//
// 結果：
// 1. 勝者の最後の発言を「決め台詞」として投稿のように大きく表示
// 2. その投稿への返信として、審判の勝利宣言を表示（票で決まったのに、AI の採点では別の人が優勢だったときは、それも出す）
// 3. 全員（2〜4人）の票・残りHP・与えたダメージ・発言数を、順位の順に並べる（3人以上なら順位も出す）
// 「もう一回」：PC（レスバを作った側）は待機画面（/host）へ戻る。前の部屋はもう始まっているので、待機画面で新しい部屋ができる
//   （同じメンバーで遊ぶときは、待機画面の「前に診断した人を呼ぶ」で呼び直せる）。
//   スマホ（PC のレスバを見ている側）には待機画面が無いので、ボタンの代わりに、次の回への参加のしかたを出す。

"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import Button from "@/components/Button";
import QrCode from "@/components/QrCode";
import Screen from "@/components/Screen";
import UserIcon from "@/components/UserIcon";
import ThemeStyle from "@/components/ThemeStyle";
import { useGame } from "@/context/GameContext";
import { MAX_HP, finalHp, ranking } from "@/lib/battle";
import { PLAYER_HANDLES } from "@/lib/players";
import { closeVote, fetchVote, getBattleRoomCode, getWatchRoomCode, sendVote, type VoteView } from "@/lib/roomClient";
import { decideVoteWinner, voteRanking, type VoteResult } from "@/lib/vote";
import type { Avatar, Battle, PlayerIndex, Turn } from "@/types";

// プレイヤー1 = 赤、2 = 青、3 = 緑、4 = 紫（バトル画面と同じ順番）
const PLAYER_TONES = ["bg-rose-500", "bg-sky-500", "bg-emerald-500", "bg-violet-500"] as const;
const VOTE_POLL_MS = 1000; // 投票の様子を見に行く間隔
const MAX_POLL_FAILURES = 5; // 続けてこの回数つながらなかったら、投票をあきらめて残りHPで結果を出す
const QR_SIZE_PX = 160; // PC に出す、観客用の QR コードの大きさ

/** 丸いアイコン（バトル画面と同じアイコン画像。画像がなければ名前の1文字目） */
function Icon({ name, player, size = 48 }: { name: string; player: PlayerIndex; size?: number }) {
  return <UserIcon handle={PLAYER_HANDLES[player]} icon={name.slice(0, 1)} color={PLAYER_TONES[player]} size={size} textClass={size >= 48 ? "text-xl" : "text-base"} />;
}

/** プレイヤーごとの合計（与えたダメージ・面白さの合計・発言数） */
function totals(turns: Turn[], player: PlayerIndex) {
  const mine = turns.filter((t) => t.speaker === player);
  return {
    damage: mine.reduce((sum, t) => sum + t.damage, 0),
    fun: mine.reduce((sum, t) => sum + t.scores.fun, 0),
    count: mine.length,
  };
}

/** 同じ分身か（スマホで、自分の分身に投票できないようにするため） */
const isSameAvatar = (a: Avatar | null, b: Avatar) =>
  !!a && a.name === b.name && a.type === b.type && JSON.stringify(a.stats) === JSON.stringify(b.stats);

/** useSyncExternalStore 用。sessionStorage の変化は見張らなくてよい（この画面を開いているあいだは変わらない） */
const noSubscribe = () => () => {};

/**
 * 投票の様子。
 *   none    … 投票しない（部屋のレスバではない・部屋につながらない）→ 残りHPで結果を出す
 *   loading … 最初の様子を読んでいるところ
 *   open    … 投票中
 *   closed  … 締め切った（票の数がそろっている）
 */
type VoteState = { phase: "none" } | { phase: "loading" } | { phase: "open"; view: VoteView } | { phase: "closed"; view: VoteView };

/** 部屋の投票を見張る。締め切るか、投票しないとわかったら止まる。ready（端末のデータを読み終えた）までは待つ */
function useRoomVote(ready: boolean, roomCode: string | null, opening: string | null) {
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

export default function WinnerPage() {
  const router = useRouter();
  const { battle, opening, myAvatar, loaded } = useGame();
  // この端末がスマホ（PC のレスバを見ている側）か。sessionStorage を読むので、ブラウザで開いてから確かめる（サーバーでは false）
  const isWatcher = useSyncExternalStore(
    noSubscribe,
    () => getWatchRoomCode() !== null,
    () => false,
  );
  // 投票する部屋。スマホは見ている部屋、PC はレスバを送った部屋
  const roomCode = useSyncExternalStore(
    noSubscribe,
    () => getWatchRoomCode() ?? getBattleRoomCode(),
    () => null,
  );
  const { state: vote, refresh } = useRoomVote(loaded && !!battle, roomCode, opening);

  useEffect(() => {
    if (loaded && !battle) router.replace("/");
  }, [loaded, battle, router]);

  if (!battle) return null;

  return (
    <div className="theme-auto min-h-dvh bg-black text-white">
      <ThemeStyle />
      <Screen>
        {vote.phase === "loading" ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
            <p className="animate-pulse text-5xl">🗳️</p>
            <p className="font-bold text-zinc-400">集計の準備をしています…</p>
          </div>
        ) : vote.phase === "open" && roomCode ? (
          <VotingView battle={battle} view={vote.view} roomCode={roomCode} isWatcher={isWatcher} myAvatar={myAvatar} onChange={refresh} />
        ) : (
          <ResultView battle={battle} counts={vote.phase === "closed" ? vote.view.counts : null} isWatcher={isWatcher} onAgain={() => router.push("/host")} />
        )}
      </Screen>
    </div>
  );
}

// ===== 投票中 =====

function VotingView({
  battle,
  view,
  roomCode,
  isWatcher,
  myAvatar,
  onChange,
}: {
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
          <div className="flex items-center gap-4 rounded-2xl border border-zinc-800 p-4">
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

// ===== 結果 =====

/** counts（票の数）があれば票で、なければ残りHPで勝敗を出す */
function ResultView({ battle, counts, isWatcher, onAgain }: { battle: Battle; counts: number[] | null; isWatcher: boolean; onAgain: () => void }) {
  const { avatars, turns } = battle;
  const count = avatars.length;
  const hp = finalHp(turns, count); // 全員の最後のHP
  // 勝者：票があれば票で決める。なければ今までどおり（レスバを作ったときに残りHPで決めたもの）
  const result: VoteResult = counts ? decideVoteWinner(counts, turns) : { winner: battle.winner, reason: "hp" };
  const byVotes = !!counts && result.reason !== "hp"; // 票で決まったか
  const order = byVotes && counts ? voteRanking(counts, turns) : ranking(turns, count);
  const winnerIndex = result.winner === "draw" ? null : result.winner;
  const winner = winnerIndex === null ? null : avatars[winnerIndex];
  // 勝者が最後にした発言 = 決め台詞
  const lastTurn = winnerIndex === null ? undefined : turns.filter((t) => t.speaker === winnerIndex).at(-1);
  const knockedOut = winnerIndex !== null && hp.every((h, p) => p === winnerIndex || h === 0); // ほかの全員のHPを0にしたか
  // AI の採点（残りHP）では、別の人が優勢だった（票でひっくり返った）
  const aiLeader = battle.winner === "draw" ? null : battle.winner;
  const upset = byVotes && winnerIndex !== null && aiLeader !== null && aiLeader !== winnerIndex;

  // 勝ち方
  const howWon =
    result.reason === "votes" && counts && winnerIndex !== null
      ? `${counts[winnerIndex]}票で勝利`
      : result.reason === "votes_hp"
        ? "同票・残りHPの差で勝利"
        : knockedOut
          ? "KO勝ち"
          : "判定勝ち（残りHPが多い）";

  return (
    <>
      <p className="border-b border-zinc-800 pb-3 text-lg font-black">🏆 決着{byVotes && <span className="ml-2 text-sm font-bold text-zinc-500">みんなの投票</span>}</p>

      <div className="flex flex-1 flex-col">
        {winner && winnerIndex !== null && lastTurn ? (
          <>
            {/* 勝者の投稿：決め台詞 */}
            <article className="flex gap-3">
              <div className="flex flex-col items-center">
                <Icon name={winner.name} player={winnerIndex} />
                <div className="mt-1 w-0.5 flex-1 bg-zinc-700" />
              </div>
              <div className="min-w-0 flex-1 pb-6">
                <p className="truncate">
                  <span className="font-bold">{winner.name}</span>
                  <span className="ml-1 text-sm text-zinc-500">{winner.type}</span>
                </p>
                <p className="text-xs font-bold text-amber-400">👑 WINNER</p>
                <p className="mt-2 text-xl font-bold leading-snug">{lastTurn.text}</p>
                <p className="mt-2 text-xs text-zinc-500">決め台詞 · {howWon}</p>
              </div>
            </article>

            {/* 審判の返信：勝利宣言 */}
            <article className="flex gap-3">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-zinc-700 text-2xl">
                👨‍⚖️
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-bold">審判</p>
                <p className="text-xs text-zinc-500">
                  返信先: <span className="text-sky-400">@{winner.name}</span>
                </p>
                <p className="mt-1 text-[15px] leading-relaxed text-zinc-100">
                  {byVotes ? `みんなの投票で、勝者は${winner.name}！` : `勝者は${winner.name}！`}
                  {lastTurn.comment}
                </p>
                {upset && aiLeader !== null && (
                  <p className="mt-2 rounded-xl bg-zinc-900 px-3 py-2 text-sm text-amber-300">
                    😳 AIの採点では{avatars[aiLeader].name}が優勢だったのに、みんなは{winner.name}を選んだ！
                  </p>
                )}
              </div>
            </article>
          </>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
            <p className="text-6xl">🤝</p>
            <h1 className="text-3xl font-black">引き分け！</h1>
            {byVotes && <p className="text-sm text-zinc-400">票も残りHPも同じでした</p>}
          </div>
        )}
      </div>

      {/* 全員の成績（票で決めたときは票が多い順、そうでなければ残りHPが多い順。3人以上なら順位も出す） */}
      <div className="flex flex-col gap-3 rounded-2xl border border-zinc-800 p-4">
        {order.map((p, rank) => {
          const t = totals(turns, p);
          return (
            <div key={p} className="flex items-center gap-3">
              {count >= 3 && <span className="w-7 shrink-0 text-center text-sm font-black text-zinc-400">{rank + 1}位</span>}
              <Icon name={avatars[p].name} player={p} size={36} />
              <div className="min-w-0 flex-1">
                <div className="flex justify-between gap-2 text-sm">
                  <span className="truncate font-bold">
                    {avatars[p].name}
                    {p === winnerIndex && " 👑"}
                  </span>
                  <span className="shrink-0 text-zinc-400">
                    {counts && <span className="mr-2 font-bold text-amber-400">🗳️ {counts[p]}票</span>}
                    HP {hp[p]} / {MAX_HP}
                  </span>
                </div>
                <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-zinc-800">
                  <div className={`h-full ${PLAYER_TONES[p]}`} style={{ width: `${(hp[p] / MAX_HP) * 100}%` }} />
                </div>
                <div className="mt-1 flex gap-4 text-xs text-zinc-500">
                  <span>💬 {t.count}</span>
                  <span className="text-rose-400">💥 {t.damage}</span>
                  <span>❤️ {t.fun}</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {isWatcher ? (
        <p className="rounded-2xl border border-zinc-800 px-4 py-3 text-center text-sm leading-relaxed text-zinc-400">
          もう一回遊ぶときは
          <br />
          会場の画面の新しい QR コードを読み取ってね
        </p>
      ) : (
        <Button variant="secondary" onClick={onAgain}>
          もう一回
        </Button>
      )}
    </>
  );
}
