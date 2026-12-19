// このファイルは何をするか：
// バトル画面（/battle）。/api/battle を呼んでレスバを受け取り、発言を1つずつSNS風の画面に出していく。
// 画面は押して行き来する（ページは変わらず、この中で切り替える）：
//   1. ホーム（タイムライン）… おすすめ／フォロー中。レスバの最初のつぶやきが流れてくる。関係ない投稿や広告も混ざる
//   2. スレッド … タイムラインのレスバを押すと開く。ここを開いてから、レスが少しずつ増えていく
//   3. 投稿の詳細 … スレッドの発言を押すと開く。その発言への返信（次の発言・審判・観客のコメント）が見られる
//   下のナビゲーションからは、見つける（トレンド入り）・通知・メッセージ（components/SnsPanels.tsx）、
//   プロフィール（components/ProfilePanel.tsx）も開ける。投稿のアイコンや名前を押しても、その人のプロフィールが開く
// 発言のいいね・リポスト・表示回数は、投稿した瞬間は0で、そこから不規則な間隔でまとめて増えていく（1 → 3 → 7 のように）。
// 全部終わったら、右下の「結果を見る」で勝敗画面（/winner）へ進む。

"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import Button from "@/components/Button";
import { AdPostView, FillerPost, SimplePost } from "@/components/FillerPost";
import FocusPost from "@/components/FocusPost";
import JudgePost from "@/components/JudgePost";
import { InteractionsContext, type Interactions } from "@/components/PostInteractions";
import ProfilePanel, { type ProfileUser } from "@/components/ProfilePanel";
import ReplyPost from "@/components/ReplyPost";
import { DmPanel, ExplorePanel, MessagesPanel, NotificationsPanel, type BattleNotification } from "@/components/SnsPanels";
import Screen from "@/components/Screen";
import { AD_POSTS, COMMON_PAST_POSTS, FILLER_POSTS, PAST_POSTS, PLAYER_PAST_POSTS, SPECTATOR_REPLIES, USER_BIOS } from "@/components/timelineFillers";
import { useGame } from "@/context/GameContext";
import { ROUNDS } from "@/lib/prompt";
import type { Battle, PlayerIndex, Turn } from "@/types";

const TURN_INTERVAL_MS = 2500; // 次の発言を出すまでの時間
const HANDLES = ["@player1", "@player2"] as const; // 分身の @ID（プレイヤー1・プレイヤー2）
const SPECTATORS_PER_POST = 3; // 投稿の詳細に出す観客のコメントの数
const GROW_MS = 12000; // 投稿してから、いいね等が伸びきるまでの時間
const TICK_MS = 400; // いいね等の数字を更新する間隔
const FILLER_TIMES = ["2分", "5分", "8分", "12分", "15分", "20分", "27分", "34分"]; // タイムラインの関係ない投稿の時間

// プロフィールを開く人：0・1 = レスバの2人、それ以外は @ID（"@judge" = 審判、ほかは関係ない投稿の人など）
type Who = PlayerIndex | string;
// レスバと関係ない人たち（タイムラインの投稿・広告・観客）。@ID からプロフィールを作るのに使う
const OTHER_USERS = [...FILLER_POSTS, ...AD_POSTS, ...SPECTATOR_REPLIES].map(({ name, handle, icon }) => ({ name, handle, icon }));
/** 文字列から毎回同じ数を作る（フォロワー数などをそれっぽくバラけさせる） */
const hashOf = (text: string) => [...text].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 100000, 7);
const PAST_COUNT = 50; // プロフィールでさかのぼれる、今までの投稿の数
const PAST_HANDLES = [...HANDLES, ...Object.keys(PAST_POSTS)]; // 今までの投稿がある人の @ID（投稿のIDに番号で入れる）
/** その人の今までの投稿（上ほど新しい）。その人専用の投稿のあとに、日常の投稿を足して PAST_COUNT 件にする */
const pastTextsOf = (handle: string) => {
  const own = (HANDLES as readonly string[]).includes(handle) ? PLAYER_PAST_POSTS : (PAST_POSTS[handle] ?? []);
  const h = hashOf(handle);
  const texts = [...own];
  // 人ごとに違う順番で日常の投稿を選ぶ（7つ飛ばしで選ぶと、50件の中で同じものが重ならない）
  for (let j = 0; texts.length < PAST_COUNT && j < COMMON_PAST_POSTS.length; j++) {
    texts.push(COMMON_PAST_POSTS[(h + j * 7) % COMMON_PAST_POSTS.length]);
  }
  return texts;
};
/** 今までの投稿の日時。いちばん新しいのが「3時間」、そこから1〜3日ずつさかのぼる */
const pastTimeOf = (handle: string, k: number, base: number) => {
  if (k === 0) return "3時間";
  let days = 0;
  for (let j = 1; j <= k; j++) days += 1 + ((hashOf(handle) + j * 13) % 3);
  const d = new Date(base - days * 24 * 60 * 60 * 1000);
  const md = `${d.getMonth() + 1}月${d.getDate()}日`;
  return d.getFullYear() === new Date(base).getFullYear() ? md : `${d.getFullYear()}年${md}`;
};

// いま表示している画面
type View =
  | { name: "home" }
  | { name: "thread" }
  | { name: "post"; index: number }
  | { name: "explore" }
  | { name: "notifications" }
  | { name: "messages" }
  | { name: "dm"; index: number }
  | { name: "profile"; who: Who };
// 下のナビゲーションから開く画面と、その見出し
const TAB_TITLES: Partial<Record<View["name"], string>> = { explore: "見つける", notifications: "通知", messages: "メッセージ" };
type HomeTab = "recommend" | "following";
const HOME_TABS: { key: HomeTab; label: string }[] = [
  { key: "recommend", label: "おすすめ" },
  { key: "following", label: "フォロー中" },
];

// SNSアプリっぽい文字（パソコン・スマホに最初から入っている文字を使う）
const SNS_FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, "Hiragino Sans", "Noto Sans JP", sans-serif';
// 下のナビゲーション（左から ホーム・見つける・通知・メッセージ・プロフィール）。icon は SVG の線の形
const NAV: { view: "home" | "explore" | "notifications" | "messages" | "profile"; label: string; icon: string }[] = [
  { view: "home", label: "ホーム", icon: "M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" },
  { view: "explore", label: "見つける", icon: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4" },
  { view: "notifications", label: "通知", icon: "M6 9a6 6 0 0 1 12 0c0 6 2 7 2 7H4s2-1 2-7M10 20a2 2 0 0 0 4 0" },
  { view: "messages", label: "メッセージ", icon: "M3 6h18v12H3zM3 6l9 7 9-7" },
  { view: "profile", label: "プロフィール", icon: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0" },
];
// いまの画面のとき、下のナビゲーションのどれを光らせるか
const NAV_OF: Record<View["name"], (typeof NAV)[number]["view"]> = {
  home: "home",
  thread: "home",
  post: "home",
  explore: "explore",
  notifications: "notifications",
  messages: "messages",
  dm: "messages",
  profile: "profile",
};

// 読み込み中・エラーのときの黒背景（いつもの Screen に入れる）
function DarkScreen({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-black text-[#e7e9ea]">
      <Screen>{children}</Screen>
    </div>
  );
}

export default function BattlePage() {
  const router = useRouter();
  const { avatars, battle, loaded, setBattle } = useGame();
  const [error, setError] = useState<string | null>(null);
  const [shown, setShown] = useState(0); // 表示済みの発言数
  const [view, setView] = useState<View>({ name: "home" }); // いま表示している画面
  const [homeTab, setHomeTab] = useState<HomeTab>("recommend"); // ホームのタブ
  const [startedAt, setStartedAt] = useState<number | null>(null); // バトルを受け取った時刻（投稿時刻の表示用）
  const [threadOpened, setThreadOpened] = useState(false); // スレッドを一度でも開いたか（開くまではレスを増やさない）
  const [appearedAt, setAppearedAt] = useState<number[]>([]); // 各発言が画面に出た時刻（いいね等を伸ばすのに使う）
  const [now, setNow] = useState(0); // いまの時刻（TICK_MS ごとに更新）
  const [seenNotifs, setSeenNotifs] = useState(0); // 通知画面で見た通知の数（これより多い分が青い丸の数）
  const [likedIds, setLikedIds] = useState<string[]>([]); // 自分がいいねした投稿のID（新しい順）
  const [repostedIds, setRepostedIds] = useState<string[]>([]); // 自分がリポストした投稿のID（新しい順）
  const requested = useRef(false);
  const bottomRef = useRef<HTMLDivElement>(null); // スレッドのいちばん下（自動スクロール用）

  // バトルを API から取得
  const fetchBattle = useCallback(async () => {
    if (!avatars) return;
    setError(null);
    try {
      const res = await fetch("/api/battle", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ avatars }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "エラーが発生しました");
      setStartedAt(Date.now());
      setBattle(data as Battle);
    } catch (e) {
      setError(e instanceof Error ? e.message : "エラーが発生しました");
    }
  }, [avatars, setBattle]);

  useEffect(() => {
    if (!loaded) return;
    if (!avatars) {
      router.replace("/");
      return;
    }
    // まだバトルがない、または前の設定（レスが少ないとき）に作ったバトルが残っていたら、作り直す
    if ((!battle || battle.turns.length < ROUNDS * 2) && !requested.current) {
      requested.current = true; // 二重に呼ばないようにする
      fetchBattle();
    }
  }, [loaded, avatars, battle, fetchBattle, router]);

  // 発言を1つずつ表示（最初のつぶやきだけ出して、スレッドが開かれるまでは続きを出さない）
  useEffect(() => {
    if (!battle || shown >= battle.turns.length) return;
    if (shown >= 1 && !threadOpened) return;
    const timer = setTimeout(
      () => {
        const t = Date.now();
        setAppearedAt((a) => [...a, t]);
        setNow(t);
        setShown((n) => n + 1);
      },
      shown === 0 ? 500 : TURN_INTERVAL_MS,
    );
    return () => clearTimeout(timer);
  }, [battle, shown, threadOpened]);

  // いいね等を伸ばすため、少しずつ時刻を進める（最後の発言が伸びきったら止める）
  const lastAppeared = appearedAt.at(-1);
  const growing = !!battle && (shown < battle.turns.length || lastAppeared === undefined || now - lastAppeared < GROW_MS);
  useEffect(() => {
    if (!growing) return;
    const timer = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(timer);
  }, [growing]);

  // 通知の数（発言ごとに「審判の引用」、2つ目からは「返信しました」も）
  const notifCount = shown > 0 ? shown * 2 - 1 : 0;

  // スレッドを見ているときは、新しい発言が出るたびにいちばん下までスクロール
  useEffect(() => {
    if (view.name === "thread" && shown > 1) bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [view.name, shown]);

  /** 画面を切り替えて、いちばん上から見せる */
  const go = (next: View) => {
    if (next.name === "thread" || next.name === "post") setThreadOpened(true);
    // 通知画面を開いた・閉じたときは、そこまでの通知を「見た」ことにする（青い丸が消える）
    if (next.name === "notifications" || view.name === "notifications") setSeenNotifs(notifCount);
    setView(next);
    window.scrollTo({ top: 0 });
  };

  if (!avatars) return null;

  // ===== エラー =====
  if (error) {
    return (
      <DarkScreen>
        <p className="text-center text-[#f4212e]">{error}</p>
        <Button variant="secondary" onClick={fetchBattle}>
          もう一度
        </Button>
      </DarkScreen>
    );
  }

  // ===== 読み込み中（古いバトルを作り直している間も） =====
  if (!battle || battle.turns.length < ROUNDS * 2) {
    return (
      <DarkScreen>
        <div className="flex flex-1 flex-col items-center justify-center gap-3">
          <p className="animate-pulse text-5xl">💬</p>
          <p className="font-bold">分身たちが口論の準備中…</p>
        </div>
      </DarkScreen>
    );
  }

  // ===== ここからバトル表示 =====
  const turns = battle.turns.slice(0, shown); // いま見えている発言
  const finished = shown >= battle.turns.length;
  const nextSpeaker = finished ? null : avatars[battle.turns[shown].speaker];
  const last = turns.length - 1;

  // 投稿からの時間。発言は TURN_INTERVAL_MS ごとに出るので、新しい順に「今」「3秒」「6秒」…とする
  const ago = (i: number) => {
    const sec = Math.round(((last - i) * TURN_INTERVAL_MS) / 1000);
    return sec === 0 ? "今" : `${sec}秒`;
  };
  // 投稿の詳細に出す時刻（例：「11:23 · 2026年12月19日」）
  const timeLabel = (i: number) => {
    if (startedAt === null) return ago(i);
    const d = new Date(startedAt + i * TURN_INTERVAL_MS);
    return `${d.toLocaleTimeString("ja-JP", { hour: "numeric", minute: "2-digit" })} · ${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
  };
  // 投稿してからの伸び具合（0〜1）。最初は速く、だんだんゆっくり増える。
  // なめらかに増やさず、2〜3秒のバラバラな間隔で「まとめて」増やす（1 → 3 → 7 のように飛ぶ）
  const growth = (i: number) => {
    const at = appearedAt[i];
    if (at === undefined) return 1;
    const elapsed = now - at;
    if (elapsed >= GROW_MS) return 1; // 時間がたったら必ず伸びきった数にする
    let step = 0; // 最後に数字が増えた時刻（投稿からの経過ms）
    for (let k = 0; ; k++) {
      const next = step + 2000 + ((i * 7919 + k * 104729) % 1001); // 投稿ごと・回ごとに違う間隔（毎回同じになる計算）
      if (next > elapsed) break;
      step = next;
    }
    const x = Math.min(1, step / GROW_MS);
    return 1 - (1 - x) * (1 - x);
  };
  const total = (t: Turn) => t.scores.logic + t.scores.counter + t.scores.fun;
  const who = (t: Turn) => ({
    name: avatars[t.speaker].name,
    handle: HANDLES[t.speaker],
    color: t.speaker === 0 ? ("red" as const) : ("blue" as const),
  });
  const replyToOf = (i: number) => (i === 0 ? null : HANDLES[turns[i - 1].speaker]);
  // 1つの発言を、タイムラインやスレッドの投稿として出すときの共通の中身
  const postProps = (i: number) => {
    const t = turns[i];
    return {
      ...who(t),
      time: ago(i),
      replyTo: replyToOf(i),
      text: t.text,
      damage: t.damage,
      total: total(t),
      replies: (i < last ? 1 : 0) + 1 + SPECTATORS_PER_POST, // 次の発言＋審判＋観客
      growth: growth(i),
      onProfile: () => openProfile(t.speaker),
      postId: `turn-${i}`,
    };
  };

  const openProfile = (target: Who) => go({ name: "profile", who: target });

  // 「〇〇さんが返信を入力中」
  const typing = nextSpeaker && (
    <p className="flex items-center gap-2 border-b border-[#2f3336] px-4 py-3 text-[13px] text-[#71767b]">
      <span className="animate-pulse text-lg leading-none">•••</span>
      {turns.length === 0 ? `${nextSpeaker.name}さんがつぶやこうとしています` : `${nextSpeaker.name}さんが返信を入力中`}
    </p>
  );

  // タイムラインに出す「レスバ」：最初のつぶやきと「スレッドを表示」だけ（レスはスレッドを開くと見える）
  const battlePreview = turns.length > 0 && (
    <div className="border-b border-[#2f3336]">
      <ReplyPost {...postProps(0)} thread onClick={() => go({ name: "thread" })} />
      <button onClick={() => go({ name: "thread" })} className="flex w-full items-center gap-3 px-4 pb-3 text-left active:bg-[#080808]">
        <span className="flex w-10 justify-center">
          <span className="h-6 w-6 rounded-full bg-[#333639]" />
        </span>
        <span className="text-[15px] text-[#1d9bf0]">スレッドを表示</span>
      </button>
    </div>
  );

  // 審判の引用ポスト（押すと、その発言の詳細へ）
  const judgePost = (i: number) => (
    <div key={`judge-${i}`} onClick={() => go({ name: "post", index: i })} className="cursor-pointer active:bg-[#080808]">
      <JudgePost
        time={ago(i)}
        comment={turns[i].comment}
        scores={turns[i].scores}
        damage={turns[i].damage}
        quotedName={who(turns[i]).name}
        quotedHandle={who(turns[i]).handle}
        quotedText={turns[i].text}
        quotedColor={who(turns[i]).color}
        postId={`judge-${i}`}
        onProfile={() => openProfile("@judge")}
      />
    </div>
  );

  // 関係ない投稿・広告（アイコンを押すとその人のプロフィール）
  const fillerPost = (f: number) => (
    <FillerPost key={`filler-${f}`} post={FILLER_POSTS[f]} time={FILLER_TIMES[f]} postId={`filler-${f}`} onProfile={() => openProfile(FILLER_POSTS[f].handle)} />
  );
  const adPost = (a: number) => <AdPostView key={`ad-${a}`} ad={AD_POSTS[a]} onProfile={() => openProfile(AD_POSTS[a].handle)} />;
  // 発言 index への審判の返信と、観客の返信（k 番目）
  const judgeReply = (index: number) => {
    const t = turns[index];
    return (
      <SimplePost
        key={`jr-${index}`}
        name="審判"
        handle="@judge"
        icon="👨‍⚖️"
        verified
        time={ago(index)}
        replyTo={who(t).handle}
        text={`${t.comment}（論理${t.scores.logic}・反論${t.scores.counter}・面白さ${t.scores.fun} → 💥${t.damage}ダメージ）`}
        likes={Math.round(total(t) * 21 * growth(index))}
        postId={`jr-${index}`}
        onProfile={() => openProfile("@judge")}
      />
    );
  };
  const spectatorOf = (index: number, k: number) => SPECTATOR_REPLIES[(index * SPECTATORS_PER_POST + k) % SPECTATOR_REPLIES.length];
  const spectatorPost = (index: number, k: number) => {
    const s = spectatorOf(index, k);
    return (
      <SimplePost
        key={`spec-${index}-${k}`}
        {...s}
        time={ago(index)}
        replyTo={who(turns[index]).handle}
        likes={Math.round((30 + (((index + 1) * (k + 3) * 17) % 400)) * growth(index))}
        postId={`spec-${index}-${k}`}
        onProfile={() => openProfile(s.handle)}
      />
    );
  };
  // プロフィールに出す「今までの投稿」（h = PAST_HANDLES の番号、k = 何番目の投稿か）
  const pastPost = (h: number, k: number) => {
    const handle = PAST_HANDLES[h];
    const text = handle ? pastTextsOf(handle)[k] : undefined;
    if (!handle || !text) return null;
    const p = HANDLES.indexOf(handle as (typeof HANDLES)[number]); // レスバの2人なら 0・1、ほかの人は -1
    const u =
      p >= 0
        ? { name: avatars[p].name, handle, icon: avatars[p].name.slice(0, 1) }
        : handle === "@judge"
          ? { name: "審判", handle, icon: "👨‍⚖️" }
          : (OTHER_USERS.find((o) => o.handle === handle) ?? { name: handle, handle, icon: "👤" });
    const id = `past-${h}-${k}`;
    return (
      <FillerPost
        key={id}
        post={{ ...u, text, likes: 20 + ((hashOf(id) * 3) % 3000) }}
        time={pastTimeOf(handle, k, startedAt ?? new Date(2026, 11, 19).getTime())}
        postId={id}
        onProfile={() => openProfile(p >= 0 ? (p as PlayerIndex) : handle)}
        iconColor={p === 0 ? "bg-[#f4212e] text-[17px] font-bold text-white" : p === 1 ? "bg-[#1d9bf0] text-[17px] font-bold text-white" : undefined}
      />
    );
  };
  const turnPost = (i: number) => <ReplyPost key={`turn-${i}`} {...postProps(i)} thread={false} onClick={() => go({ name: "post", index: i })} />;
  /** 投稿のID（例："turn-3"）から、その投稿を作る（プロフィールのリポスト・いいね欄で使う） */
  const renderById = (id: string) => {
    const [kind, a, b] = id.split("-");
    const n = Number(a);
    if (kind === "filler") return fillerPost(n);
    if (kind === "past") return pastPost(n, Number(b));
    if (n >= turns.length) return null; // まだ出ていない発言
    if (kind === "turn") return turnPost(n);
    if (kind === "judge") return judgePost(n);
    if (kind === "jr") return judgeReply(n);
    if (kind === "spec") return spectatorPost(n, Number(b));
    return null;
  };

  // ===== 1. ホーム（タイムライン） =====
  const home =
    homeTab === "recommend" ? (
      <>
        {fillerPost(0)}
        {battlePreview}
        {turns.length === 0 && typing}
        {adPost(0)}
        {last >= 0 && judgePost(last)}
        {fillerPost(1)}
        {fillerPost(2)}
        {adPost(1)}
        {fillerPost(3)}
        {fillerPost(4)}
        {adPost(2)}
        {FILLER_POSTS.slice(5).map((_, k) => fillerPost(k + 5))}
      </>
    ) : (
      // フォロー中：レスバの2人と審判の投稿だけ
      <>
        {battlePreview}
        {turns.length === 0 && typing}
        {turns.map((_, i) => judgePost(i)).reverse()}
      </>
    );

  // ===== 2. スレッド（レスバの全部の発言） =====
  const thread = (
    <>
      {turns.length > 0 && (
        <FocusPost
          {...who(turns[0])}
          replyTo={null}
          text={turns[0].text}
          timeLabel={timeLabel(0)}
          damage={turns[0].damage}
          total={total(turns[0])}
          replies={postProps(0).replies}
          growth={growth(0)}
          onProfile={postProps(0).onProfile}
          postId="turn-0"
        />
      )}
      {turns.slice(1).map((_, k) => {
        const i = k + 1;
        return <ReplyPost key={i} {...postProps(i)} thread={i < last || !finished} onClick={() => go({ name: "post", index: i })} />;
      })}
      {typing}
      <div ref={bottomRef} />
    </>
  );

  // ===== 3. 投稿の詳細（その発言への返信が見られる） =====
  const postDetail = (index: number) => {
    const t = turns[index];
    if (!t) return null;
    return (
      <>
        {/* 上に、この発言までの流れ（押すとその発言の詳細へ） */}
        {turns.slice(0, index).map((_, i) => (
          <ReplyPost key={i} {...postProps(i)} thread onClick={() => go({ name: "post", index: i })} />
        ))}
        <FocusPost
          {...who(t)}
          replyTo={replyToOf(index)}
          text={t.text}
          timeLabel={timeLabel(index)}
          damage={t.damage}
          total={total(t)}
          replies={postProps(index).replies}
          growth={growth(index)}
          onProfile={postProps(index).onProfile}
          postId={`turn-${index}`}
        />

        {/* 返信：次の発言（相手の言い返し） → 審判 → 観客 */}
        {index < last && <ReplyPost {...postProps(index + 1)} thread={false} onClick={() => go({ name: "post", index: index + 1 })} />}
        {index === last && typing}
        {judgeReply(index)}
        {Array.from({ length: SPECTATORS_PER_POST }, (_, k) => spectatorPost(index, k))}
      </>
    );
  };

  // ===== 通知（レスバの返信・審判の引用。新しい順） =====
  const notifications: BattleNotification[] = turns
    .flatMap((t, i): BattleNotification[] => [
      ...(i > 0
        ? [{ icon: who(t).name.slice(0, 1), color: t.speaker === 0 ? "bg-[#f4212e]" : "bg-[#1d9bf0]", text: `${who(t).name}さんが返信しました`, quote: t.text, onClick: () => go({ name: "post", index: i }) }]
        : []),
      { icon: "👨‍⚖️", text: `審判が${who(t).name}さんのポストを引用しました`, quote: t.comment, onClick: () => go({ name: "post", index: i }) },
    ])
    .reverse();
  const players = ([0, 1] as const).map((p) => ({ name: avatars[p].name, handle: HANDLES[p], color: p === 0 ? "bg-[#f4212e]" : "bg-[#1d9bf0]" }));
  // ===== プロフィール（全員分） =====
  const likesOf = (i: number) => Math.round(total(turns[i]) * 13 * growth(i)); // その発言のいま見えているいいね数
  const isPlayer = (target: Who): target is PlayerIndex => target === 0 || target === 1;
  const profileUser = (target: Who): ProfileUser => {
    if (isPlayer(target)) {
      const a = avatars[target];
      return {
        name: a.name,
        handle: HANDLES[target],
        icon: a.name.slice(0, 1),
        color: target === 0 ? "bg-[#f4212e]" : "bg-[#1d9bf0]",
        banner: target === 0 ? "bg-gradient-to-r from-[#f4212e] to-[#7a1017]" : "bg-gradient-to-r from-[#1d9bf0] to-[#0b4a75]",
        bio: `${a.type}のAI分身。${a.tone}`,
        tags: [`${a.profile.type}（${a.profile.archetype}）`, `攻撃性：${a.profile.aggression}`, `メンタル：${a.profile.resilience}`, ...a.profile.fightingStyle, ...a.profile.weaknesses.map((w) => `弱点：${w}`)],
        stats: [
          { label: "論理力", value: a.stats.logic },
          { label: "煽り力", value: a.stats.provoke },
          { label: "メンタル", value: a.stats.mental },
          { label: "ユーモア", value: a.stats.humor },
        ],
        following: 120 + target * 37,
        // フォロワーは、自分の発言のいいねが増えるほど増える
        followers: 1200 + target * 345 + turns.reduce((sum, t, i) => sum + (t.speaker === target ? likesOf(i) : 0), 0),
        joined: "2026年12月",
      };
    }
    if (target === "@judge") {
      return {
        name: "審判",
        handle: "@judge",
        icon: "👨‍⚖️",
        color: "bg-[#333639]",
        banner: "bg-gradient-to-r from-[#333639] to-[#16181c]",
        bio: "レスバの審判です。論理・反論・面白さの3つで、0〜10点で採点します。\n公平がモットー。DMでの買収は受け付けていません。",
        tags: ["公式", "審判歴10年"],
        following: 0,
        followers: 52000 + turns.reduce((sum, _, i) => sum + Math.round(likesOf(i) / 2), 0),
        joined: "2015年4月",
      };
    }
    // レスバと関係ない人（タイムラインの投稿・広告・観客）
    const u = OTHER_USERS.find((o) => o.handle === target) ?? { name: target, handle: target, icon: "👤" };
    const h = hashOf(u.handle);
    return {
      name: u.name,
      handle: u.handle,
      icon: u.icon,
      color: "bg-[#333639]",
      banner: "bg-gradient-to-r from-[#202327] to-[#2f3336]",
      bio: USER_BIOS[u.handle] ?? "よろしくお願いします。",
      following: 50 + (h % 900),
      followers: 300 + ((h * 7) % 30000),
      joined: `${2012 + (h % 14)}年${1 + (h % 12)}月`,
    };
  };
  // プロフィールの「ポスト」タブに出す投稿（新しい順）
  const profilePosts = (target: Who) => {
    // いまのレスバでの投稿の下に、「今までの投稿」（50件）も並べる
    const h = PAST_HANDLES.indexOf(isPlayer(target) ? HANDLES[target] : target);
    const past = h >= 0 ? Array.from({ length: PAST_COUNT }, (_, k) => pastPost(h, k)) : [];
    if (isPlayer(target)) return [...turns.map((t, i) => (t.speaker === target ? turnPost(i) : null)).reverse(), ...past];
    if (target === "@judge") return [...turns.map((_, i) => judgePost(i)).reverse(), ...past];
    const f = FILLER_POSTS.findIndex((p) => p.handle === target);
    const a = AD_POSTS.findIndex((p) => p.handle === target);
    // 観客は、レスバの投稿にした返信
    const replies = turns.flatMap((_, i) =>
      Array.from({ length: SPECTATORS_PER_POST }, (_, k) => (spectatorOf(i, k).handle === target ? spectatorPost(i, k) : null)),
    );
    return [...replies.reverse(), f >= 0 ? fillerPost(f) : null, a >= 0 ? adPost(a) : null, ...past];
  };
  // 見出しの「〇件のポスト」。レスバの2人は表示している数、ほかの人は昔から使っている設定なので 1,000〜100,000 件くらい
  const postCount = (target: Who) =>
    isPlayer(target) ? profilePosts(target).filter(Boolean).length : 1000 + ((hashOf(String(target)) * 13) % 99001);
  // リポスト・いいねタブ：自分（プレイヤー1）のときは、自分で押した投稿を出す
  const profileReposts = (target: Who) => (target === 0 ? repostedIds.map(renderById) : []);
  const profileLikes = (target: Who) => (target === 0 ? likedIds.map(renderById) : []);

  // いいね・リポストの付け外し（投稿の部品は useInteractions() でこれを使う）
  const toggleIn = (ids: string[], id: string) => (ids.includes(id) ? ids.filter((x) => x !== id) : [id, ...ids]);
  const interactions: Interactions = {
    liked: (id) => likedIds.includes(id),
    reposted: (id) => repostedIds.includes(id),
    toggleLike: (id) => setLikedIds((ids) => toggleIn(ids, id)),
    toggleRepost: (id) => setRepostedIds((ids) => toggleIn(ids, id)),
  };

  const title = TAB_TITLES[view.name];
  const unread = view.name === "notifications" ? 0 : notifCount - seenNotifs; // まだ見ていない通知の数

  return (
    <InteractionsContext.Provider value={interactions}>
      <div className="min-h-dvh bg-black text-[#e7e9ea]" style={{ fontFamily: SNS_FONT }}>
        <Screen bare>
          {/* 上に固定する見出し */}
          <header className="sticky top-0 z-10 border-b border-[#2f3336] bg-black/65 backdrop-blur-md">
            {view.name === "home" ? (
              <>
                <div className="grid h-[53px] grid-cols-[40px_1fr_40px] items-center px-4">
                  <button
                    onClick={() => go({ name: "profile", who: 0 })}
                    className="flex h-8 w-8 items-center justify-center rounded-full bg-[#f4212e] text-[13px] font-bold text-white"
                    aria-label="プロフィール"
                  >
                    {avatars[0].name.slice(0, 1)}
                  </button>
                  <p className="text-center text-[17px] font-bold">ホーム</p>
                  <span className="text-right text-xl">⚙</span>
                </div>
                <nav className="grid grid-cols-2 text-[15px]">
                  {HOME_TABS.map((t) => (
                    <button key={t.key} onClick={() => setHomeTab(t.key)} className="flex justify-center py-4 active:bg-[#181818]">
                      <span className={`relative ${homeTab === t.key ? "font-bold text-[#e7e9ea]" : "text-[#71767b]"}`}>
                        {t.label}
                        {homeTab === t.key && <span className="absolute -bottom-4 left-0 h-1 w-full rounded-full bg-[#1d9bf0]" />}
                      </span>
                    </button>
                  ))}
                </nav>
              </>
            ) : title ? (
              <div className="flex h-[53px] items-center px-4">
                <p className="text-[20px] font-bold">{title}</p>
              </div>
            ) : (
              <div className="flex h-[53px] items-center gap-6 px-4">
                {/* 戻る：投稿の詳細 → スレッド → ホーム、会話 → メッセージ */}
                <button
                  onClick={() => go(view.name === "post" ? { name: "thread" } : view.name === "dm" ? { name: "messages" } : { name: "home" })}
                  className="text-xl"
                  aria-label="戻る"
                >
                  ←
                </button>
                {view.name === "profile" ? (
                  <div className="leading-5">
                    <p className="text-[20px] font-bold">{profileUser(view.who).name}</p>
                    <p className="text-[13px] text-[#71767b]">{postCount(view.who).toLocaleString()}件のポスト</p>
                  </div>
                ) : (
                  <p className="text-[20px] font-bold">{view.name === "dm" ? "メッセージ" : "ポスト"}</p>
                )}
              </div>
            )}
          </header>

          <section className="flex flex-1 flex-col">
            {view.name === "home" && home}
            {view.name === "thread" && thread}
            {view.name === "post" && postDetail(view.index)}
            {view.name === "explore" && <ExplorePanel players={players} battlePosts={turns.length} onOpenBattle={() => go({ name: "thread" })} onProfile={openProfile} />}
            {view.name === "notifications" && <NotificationsPanel items={notifications} />}
            {view.name === "messages" && <MessagesPanel onOpen={(index) => go({ name: "dm", index })} />}
            {view.name === "dm" && <DmPanel index={view.index} />}
            {view.name === "profile" && (
              <ProfilePanel
                key={String(view.who)}
                user={profileUser(view.who)}
                posts={profilePosts(view.who)}
                reposts={profileReposts(view.who)}
                likes={profileLikes(view.who)}
              />
            )}
          </section>

          {/* 下のナビゲーションに隠れないための余白 */}
          <div className="h-32 shrink-0" />

          {/* 右下の丸いボタン（終わったら「結果を見る」） */}
          <div className="pointer-events-none fixed inset-x-0 bottom-[68px] z-20 mx-auto flex w-full max-w-md justify-end px-4">
            {finished ? (
              <button
                onClick={() => router.push("/winner")}
                className="pointer-events-auto rounded-full bg-[#1d9bf0] px-6 py-3.5 text-[15px] font-bold text-white shadow-lg shadow-black/50 active:bg-[#1a8cd8]"
              >
                結果を見る
              </button>
            ) : (
              <span className="flex h-14 w-14 items-center justify-center rounded-full bg-[#1d9bf0] text-3xl font-light text-white shadow-lg shadow-black/50">
                +
              </span>
            )}
          </div>

          {/* 下に固定するナビゲーション（ホーム・見つける・通知・メッセージ・プロフィール） */}
          <nav className="fixed inset-x-0 bottom-0 z-20 mx-auto grid h-[53px] w-full max-w-md grid-cols-5 border-t border-[#2f3336] bg-black/85 backdrop-blur-md">
            {NAV.map((n) => {
              const active = NAV_OF[view.name] === n.view;
              return (
                <button
                  key={n.view}
                  onClick={() => go(n.view === "profile" ? { name: "profile", who: 0 } : { name: n.view })}
                  className={`relative flex items-center justify-center ${active ? "text-[#e7e9ea]" : "text-[#71767b]"}`}
                  aria-label={n.label}
                >
                  <svg viewBox="0 0 24 24" className="h-[26px] w-[26px]" fill="none" stroke="currentColor" strokeWidth={active ? 2.4 : 1.8} strokeLinecap="round" strokeLinejoin="round">
                    <path d={n.icon} />
                  </svg>
                  {/* まだ見ていない通知の数の青い丸（通知画面を開くと消える） */}
                  {n.view === "notifications" && unread > 0 && (
                    <span className="absolute right-[calc(50%-20px)] top-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#1d9bf0] px-1 text-[10px] font-bold text-white">
                      {unread}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </Screen>
      </div>
    </InteractionsContext.Provider>
  );
}
