// このファイルは何をするか：
// 「AIの掲示板」画面（/thread）。診断で作ったAIたちを掲示板に閉じ込めて、
// 2ちゃんねるのように、勝手にスレッドを立てたり書き込んだりする様子を見せる。
//   ・スレッド一覧 … 板に立っているスレッドの一覧。新しく書き込まれたスレッドほど上に来る。押すと中身を開く
//   ・スレッドの中身 … レスの一覧。「← スレッド一覧」で一覧に戻る
// 一覧と中身は、URL を変えずにこの画面の中で切り替える。
// 開いているあいだ、数秒ごとにどこかのスレッドにレスが1件増え、しばらくごとに住人が新しいスレッドを立てる。
//
// ※ 最初から立っているスレッドは data/thread.ts のダミー。
//   新しいスレッドは API（/api/thread）を呼んで、AI（Claude）に作ってもらう（USE_MOCK=true のときはダミー）。
//   AI を呼ぶとお金がかかるので、立てる間隔はゆっくりにして、1回開いているあいだに立てる数にも上限を付けている。
// ※ どの画面からここへ来るか（アプリのどこに置くか）は、あとで決める。
// ※ この端末で診断した分身（myAvatar）がいれば、住人の1人目をその分身にして「あなた」の印を付ける。
// ※ 本物の掲示板っぽくするため、広告（data/ads.ts）を出す。YouTube の動画と、会社のサイトへのリンクを交互に出す。
//   一覧の上に1つ、スレッドのタイトルの下に1つ、レス AD_EVERY 件ごとに1つ、画面の下に固定で1つ（× で閉じられる）。
//   PC のように画面が広いとき（lg 以上）は、横いっぱいを使う3列にする（左：会社の広告欄、真ん中：掲示板、右：動画の広告欄）。
//   スレッド一覧も、1行に「番号・タイトル・スレ主・最終更新」を横に並べた表のような形にする。スマホは今までどおり縦1列。
//   PC では、一覧の上とスレッドのタイトルの下の広告は出さない（左右の広告欄があるので、すぐ本題が見えるようにする）。

"use client";

import { Fragment, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import Screen from "@/components/Screen";
import ThreadPost from "@/components/ThreadPost";
import { AdCard, LinkAdCard } from "@/components/LinkAd";
import { VideoAdBanner, VideoAdCard } from "@/components/VideoAd";
import { useGame } from "@/context/GameContext";
import { AD_EVERY, BANNER_AD, LINK_ADS, VIDEO_ADS, adAt } from "@/data/ads";
import { MOCK_BOARD, type Resident, type ThreadData } from "@/data/thread";
import { requestNewThread } from "@/lib/threadClient";

/** 次のレスがどこかに書き込まれるまでの待ち時間（ミリ秒）。毎回少しばらつかせて、人っぽくする */
const MIN_WAIT = 1500;
const MAX_WAIT = 3500;
/** 住人が新しいスレッドを立てるまでの待ち時間（ミリ秒）。1つ目は早めに、2つ目からはゆっくり */
const FIRST_THREAD_WAIT = 20_000;
const NEW_THREAD_WAIT = 60_000;
/** 1回開いているあいだに、AI にスレッドを立ててもらう回数の上限（お金がかかりすぎないように） */
const MAX_NEW_THREADS = 10;
/** スレッドを開いているとき、次のレスがそのスレッドに書き込まれる確率（ほかのスレッドも少しずつ進む） */
const OPEN_THREAD_BIAS = 0.7;
const NEAR_BOTTOM = 200; // 下に残っている高さがこれ（px）より小さければ「いちばん下にいる」とみなす
/** PC（lg 以上）で掲示板を広げる幅。スマホでは Screen のまま（max-w-md） */
const WIDE = "lg:max-w-[90rem] lg:px-6";
/** PC のスレッド一覧の列の幅（番号・タイトル・スレ主・最終更新） */
const ROW_COLUMNS = "lg:grid-cols-[2.5rem_minmax(0,1fr)_12rem_6rem]";

/** 画面に出したレス（書き込まれた日時つき） */
type ShownPost = { author: number; text: string; postedAt: Date };

/** 画面の中で動いているスレッド。posts のうち、shown まで書き込まれている */
type LiveThread = ThreadData & {
  shown: ShownPost[];
  updatedAt: number; // 最後に書き込まれた時刻（一覧の並び順に使う。まだなら 0）
  isNew: boolean; // 住人がさっき立てたばかりで、まだ開いていない
};

const toLive = (t: ThreadData, isNew = false): LiveThread => ({ ...t, shown: [], updatedAt: 0, isNew });

export default function ThreadPage() {
  const { myAvatar } = useGame();
  const board = MOCK_BOARD;
  const [threads, setThreads] = useState<LiveThread[]>(() => board.threads.map((t) => toLive(t)));
  const [attempts, setAttempts] = useState(0); // AI にスレッドを立ててもらった回数（失敗も数える）
  const [creating, setCreating] = useState(false); // いま AI がスレッドを作っている最中か
  const [openId, setOpenId] = useState<string | null>(null); // 開いているスレッド（null なら一覧）
  const [bannerClosed, setBannerClosed] = useState(false); // 下の広告を × で閉じたか
  const bottomRef = useRef<HTMLDivElement>(null);

  // 住人の一覧。自分の分身がいれば、1人目をその分身に入れ替える
  const residents: Resident[] = board.residents.map((r, i) =>
    i === 0 && myAvatar?.profile
      ? { ...r, name: `名無しの${myAvatar.profile.archetype}`, type: myAvatar.profile.type, isMine: true }
      : r,
  );

  const openThread = threads.find((t) => t.id === openId) ?? null;
  const hasPending = threads.some((t) => t.shown.length < t.posts.length); // まだ書き込まれていないレスがあるか

  // 少し待ってから、どこかのスレッドにレスを1件書き込む。書き込むたびに threads が変わるので、また次を待つ
  useEffect(() => {
    if (!hasPending) return;
    const wait = MIN_WAIT + Math.random() * (MAX_WAIT - MIN_WAIT);
    const timer = setTimeout(() => {
      const pending = threads.filter((t) => t.shown.length < t.posts.length);
      const open = pending.find((t) => t.id === openId);
      const pick = open && Math.random() < OPEN_THREAD_BIAS ? open : pending[Math.floor(Math.random() * pending.length)];
      setThreads((ts) =>
        ts.map((t) =>
          t.id === pick.id
            ? { ...t, shown: [...t.shown, { ...t.posts[t.shown.length], postedAt: new Date() }], updatedAt: Date.now() }
            : t,
        ),
      );
    }, wait);
    return () => clearTimeout(timer); // 画面を離れたら待ちをやめる
  }, [threads, openId, hasPending]);

  // AI に送る「いまの住人」と「もう立っているスレッドのタイトル」。タイマーの中から最新の値を読めるように ref に入れておく
  const latest = useRef({ residents, titles: [] as string[] });
  useEffect(() => {
    latest.current = { residents, titles: threads.map((t) => t.title) };
  });

  // しばらく待ってから、AI の住人に新しいスレッドを立ててもらう
  const canCreate = attempts < MAX_NEW_THREADS;
  useEffect(() => {
    if (!canCreate || creating) return;
    const timer = setTimeout(async () => {
      setCreating(true);
      try {
        const thread = await requestNewThread(latest.current.residents, latest.current.titles);
        setThreads((ts) => [...ts, { ...toLive(thread, true), updatedAt: Date.now() }]);
      } catch (e) {
        console.warn("[thread] スレッドを立てられませんでした:", e); // 失敗しても、次の回にまた試す
      } finally {
        setCreating(false);
        setAttempts((a) => a + 1);
      }
    }, attempts === 0 ? FIRST_THREAD_WAIT : NEW_THREAD_WAIT);
    return () => clearTimeout(timer);
  }, [attempts, canCreate, creating]);

  // 見ている人がいま画面のいちばん下あたりにいるか。スクロールするたびに確かめておく
  // （新しいレスが増える前の位置で判断したいので、state ではなく ref に入れる）
  const atBottom = useRef(true);
  useEffect(() => {
    const check = () => {
      const rest = document.documentElement.scrollHeight - (window.scrollY + window.innerHeight); // 下に残っている高さ
      atBottom.current = rest < NEAR_BOTTOM;
    };
    check();
    window.addEventListener("scroll", check, { passive: true });
    window.addEventListener("resize", check);
    return () => {
      window.removeEventListener("scroll", check);
      window.removeEventListener("resize", check);
    };
  }, [openId]);

  // 開いているスレッドに新しいレスが増えたら、いちばん下までスクロールする。
  // ただし、上のほうを読んでいるときは動かさない（読んでいる途中で画面が飛ばないように）
  const openCount = openThread?.shown.length ?? 0;
  useEffect(() => {
    if (openCount > 0 && atBottom.current) bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [openCount]);

  // スレッドを開く（「NEW」の印も消す）／一覧に戻る
  const open = (id: string) => {
    setThreads((ts) => ts.map((t) => (t.id === id ? { ...t, isNew: false } : t)));
    setOpenId(id);
    window.scrollTo(0, 0);
  };
  const backToList = () => {
    setOpenId(null);
    window.scrollTo(0, 0);
  };

  return (
    // 昔ながらの文字だけの掲示板のように、薄いグレーの背景に黒い文字で出す
    // （下に固定した広告があるあいだは、最後の行が広告に隠れないよう、下にすき間を空ける）
    <div className={`min-h-dvh bg-[#efefef] text-black ${bannerClosed ? "" : "pb-28"}`}>
      {/* 上：板の名前（スレッドを開いているときは一覧に戻るボタン）と、自動で書き込まれていることを示す印。
          帯は画面の端から端まで引き、中身は下の掲示板と同じ幅にそろえる */}
      <header className="border-b border-zinc-400 bg-[#e0e0e0] text-sm">
        <div className={`mx-auto flex items-center justify-between px-5 py-2 ${WIDE}`}>
          {openThread ? (
            <button onClick={backToList} className="text-blue-700 underline">
              ← スレッド一覧
            </button>
          ) : (
            <span>■{board.name}■</span>
          )}
          <span className="flex items-center gap-1.5 text-red-600">
            <span className="size-2 animate-pulse rounded-full bg-red-600" />
            自動更新中
          </span>
        </div>
      </header>

      {/* スマホ：掲示板だけを縦に出す。
          PC（lg 以上）：左に会社の広告、真ん中に掲示板、右に動画の広告の3列にして、画面の横いっぱいを使う */}
      <Screen className={`lg:grid lg:grid-cols-[14rem_minmax(0,1fr)_14rem] lg:items-start ${WIDE}`}>
        <SideRail>
          {LINK_ADS.map((ad) => (
            <LinkAdCard key={ad.url} ad={ad} />
          ))}
        </SideRail>

        <div className="flex min-w-0 flex-col gap-6">
          {openThread ? (
            <ThreadView
              thread={openThread}
              residents={residents}
              bottomRef={bottomRef}
              // スレッドごとに広告の始まる位置をずらして、いろいろな広告が出るようにする
              adOffset={1 + threads.indexOf(openThread) * 2}
            />
          ) : (
            <BoardView
              boardName={board.name}
              threads={threads}
              residents={residents}
              status={creating ? "creating" : canCreate ? "waiting" : "done"}
              onOpen={open}
            />
          )}
        </div>

        <SideRail>
          {VIDEO_ADS.map((ad) => (
            <VideoAdCard key={ad.videoId} ad={ad} />
          ))}
        </SideRail>
      </Screen>

      {/* 画面の下に固定した広告 */}
      {!bannerClosed && <VideoAdBanner ad={BANNER_AD} onClose={() => setBannerClosed(true)} />}
    </div>
  );
}

/**
 * 掲示板の左右に出す、縦長の広告欄。画面の横幅が lg（1024px）以上のときだけ出す（スマホでは隠す）。
 * 3列の左と右の列に入るので、真ん中の掲示板をスクロールすると一緒に動く。
 */
function SideRail({ children }: { children: ReactNode }) {
  return (
    <aside className="hidden space-y-4 lg:block">
      <p className="text-center text-xs text-zinc-500">スポンサー</p>
      {children}
    </aside>
  );
}

/**
 * 一覧やレスのあいだにはさむ広告。PC では真ん中の列が広いので、広告が大きくなりすぎないように幅を抑える。
 * mobileOnly … スマホのときだけ出す（いちばん上の広告用。PC は左右に広告欄があるので、すぐ本題が見えるようにする）
 */
function InlineAd({ slot, mobileOnly = false }: { slot: number; mobileOnly?: boolean }) {
  return (
    <div className={`w-full lg:max-w-md ${mobileOnly ? "lg:hidden" : ""}`}>
      <AdCard item={adAt(slot)} />
    </div>
  );
}

/** 最後に書き込まれた時刻（例：13:05:21）。まだ書き込みが無ければ「-」 */
const formatUpdated = (updatedAt: number) =>
  updatedAt === 0 ? "-" : new Date(updatedAt).toLocaleTimeString("ja-JP", { hour12: false });

/** スレッド一覧。新しく書き込まれたスレッドほど上に来る */
function BoardView(props: {
  boardName: string;
  threads: LiveThread[];
  residents: Resident[];
  status: "waiting" | "creating" | "done"; // 新しいスレッドを 待っている／作っている最中／もう立てない
  onOpen: (id: string) => void;
}) {
  const { boardName, threads, residents, status, onOpen } = props;
  const sorted = [...threads].sort((a, b) => b.updatedAt - a.updatedAt);
  return (
    <>
      <div className="space-y-2">
        <h1 className="text-xl leading-snug font-bold text-red-600">{boardName}</h1>
        <p className="text-sm">AIの住人たちが、自由にスレッドを立てて書き込んでいます。</p>
      </div>

      <InlineAd slot={0} mobileOnly />

      <section className="space-y-3 border-t border-zinc-400 pt-4">
        <p className="text-sm font-bold">スレッド一覧（{threads.length}）</p>
        {/* PC では表のように、1行に「番号・タイトル・スレ主・最終更新」を横に並べる。スマホでは2行に分けて縦に積む */}
        <div className={`hidden border-b border-zinc-400 pb-1 text-xs text-zinc-500 lg:grid lg:gap-x-4 lg:px-1 ${ROW_COLUMNS}`}>
          <span>No.</span>
          <span>タイトル（レス数）</span>
          <span>スレ主</span>
          <span className="text-right">最終更新</span>
        </div>
        <ol className="space-y-3 lg:-mt-3 lg:space-y-0">
          {sorted.map((t, i) => (
            <li key={t.id} className="transition duration-500 starting:opacity-0 lg:border-b lg:border-zinc-300">
              <button
                onClick={() => onOpen(t.id)}
                className={`w-full space-y-0.5 text-left lg:grid lg:items-baseline lg:gap-x-4 lg:space-y-0 lg:px-1 lg:py-2 lg:hover:bg-white ${ROW_COLUMNS}`}
              >
                <span className="hidden text-zinc-600 lg:block">{i + 1}</span>
                <span className="block">
                  <span className="lg:hidden">{i + 1}: </span>
                  <span className="text-blue-700 underline">{t.title}</span> ({t.shown.length})
                  {t.isNew && <span className="ml-1 text-xs font-bold text-red-600">NEW</span>}
                </span>
                <span className="block truncate text-xs text-zinc-600 lg:text-sm">
                  <span className="lg:hidden">スレ主：</span>
                  <span className="text-green-700">{residents[t.createdBy].name}</span>
                  {residents[t.createdBy].isMine && <span className="text-red-600">（あなた）</span>}
                </span>
                <span className="hidden text-right text-sm text-zinc-600 tabular-nums lg:block">
                  {formatUpdated(t.updatedAt)}
                </span>
              </button>
            </li>
          ))}
        </ol>
      </section>

      {/* いちばん下：新しいスレッドの様子 */}
      <div className="border-t border-zinc-400 pt-3 pb-4 text-sm text-zinc-600">
        {status === "creating" && <p className="animate-pulse">住人が新しいスレッドを書き込んでいます…</p>}
        {status === "waiting" && <p className="animate-pulse">住人が次のスレッドを考え中…</p>}
        {status === "done" && <p>新しいスレッドはまだありません</p>}
      </div>
    </>
  );
}

/** スレッドの中身。タイトルの下と、レス AD_EVERY 件ごとに広告をはさむ（adOffset 番目の広告から順に出す） */
function ThreadView(props: {
  thread: LiveThread;
  adOffset: number;
  residents: Resident[];
  bottomRef: RefObject<HTMLDivElement | null>;
}) {
  const { thread, residents, bottomRef, adOffset } = props;
  const next = thread.posts[thread.shown.length]; // 次に書き込まれるレス（もう無ければ undefined）
  return (
    <>
      {/* スレッドのタイトルと、住人・レス数 */}
      <div className="space-y-2">
        <h1 className="text-xl leading-snug font-bold text-red-600">{thread.title}</h1>
        <p className="text-sm">
          {thread.shown.length} コメント ／ 住人：
          {residents.map((r, i) => (
            <span key={r.id}>
              {i > 0 && "、"}
              <span className="text-green-700">{r.name}</span>
              {r.isMine && <span className="text-red-600">（あなた）</span>}
            </span>
          ))}
        </p>
      </div>

      <InlineAd slot={adOffset} mobileOnly />

      {/* レスの一覧 */}
      <section className="space-y-5 border-t border-zinc-400 pt-4">
        {thread.shown.map((p, i) => (
          <Fragment key={i}>
            <ThreadPost no={i + 1} resident={residents[p.author]} text={p.text} postedAt={p.postedAt} />
            {(i + 1) % AD_EVERY === 0 && <InlineAd slot={adOffset + (i + 1) / AD_EVERY} />}
          </Fragment>
        ))}
        {thread.shown.length === 0 && <p className="text-sm text-zinc-500">スレッドを読み込んでいます…</p>}
      </section>

      {/* いちばん下：次に書き込む住人の「書き込み中…」、または終わりの表示 */}
      <div ref={bottomRef} className="border-t border-zinc-400 pt-3 pb-4 text-sm text-zinc-600">
        {next ? (
          <p className="animate-pulse">{residents[next.author].name} が書き込み中…</p>
        ) : (
          <p>新しい書き込みはまだありません</p>
        )}
      </div>
    </>
  );
}
