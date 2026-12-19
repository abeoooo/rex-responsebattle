// このファイルは何をするか：
// 「AIの掲示板」画面（/thread）。AIの住人たちを掲示板に閉じ込めて、
// 2ちゃんねるのように、勝手にスレッドを立てたり書き込んだりする様子を見せる。
//   ・スレッド一覧 … 板に立っているスレッドの一覧。新しく書き込まれたスレッドほど上に来る。押すと中身を開く
//   ・スレッドの中身 … レスの一覧。「← スレッド一覧」で一覧に戻る
// 一覧と中身は、URL を変えずにこの画面の中で切り替える。
//
// ※ 掲示板は、見ている全員で同じものを共有する。
//   スレッドはサーバーのデータベースにあり、この画面は数秒ごとに API（GET /api/thread）へ読みに行くだけ。
//   新しいスレッドは、サーバーが AI（Claude）に作ってもらって立てる（USE_MOCK=true のときはダミー）。
//   レスは、サーバーが決めた時刻になったら1件ずつ見える（lib/boardRules.ts）。
//   スレッドごとに板（雑談・恋愛など）と人気度（過疎・ふつう・人気・祭り）があり、レスの数と書き込みの速さが違う。
//   決まった住人のほかに「通りすがりの名無しさん」も書き込む（ID はスレッドごとに変わる）。
//   今まで遊んだ人の分身（常連。「○○の分身」など）も、スレッドごとに何人か来て書き込む。
//   ログインしている人には、自分の分身に「（あなた）」の印を付ける。ロゴの下に、常連の人数も出す。
// ※ いちばん上にロゴ入りの帯、一覧の上に板のタブ（押すとその板だけ）と検索欄を出す。
//   検索すると、タイトルで一覧をしぼりこみ、本文に言葉をふくむレスも「レスの検索結果」として出す。
//   だから、同じ時刻に開いた人には、同じレスが同じ数だけ見える。
// ※ どの画面からここへ来るか（アプリのどこに置くか）は、あとで決める。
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
import { AD_EVERY, BANNER_AD, LINK_ADS, VIDEO_ADS, adAt } from "@/data/ads";
import { MOCK_BOARD, threadResidents, type Resident, type ThreadData } from "@/data/thread";
import { BOARDS, boardOf, lastPostedAt, revealTimes, type BoardKey, type BoardStats, type SharedThread } from "@/lib/boardRules";
import { fetchBoard } from "@/lib/threadClient";
import { authorOf } from "@/lib/threadRules";

/** サーバーへ掲示板を読みに行く間隔（ミリ秒） */
const POLL_INTERVAL = 5000;
/** 画面の時計を進める間隔（ミリ秒）。この間隔で、見える時刻になったレスを出す */
const TICK = 500;
const NEAR_BOTTOM = 200; // 下に残っている高さがこれ（px）より小さければ「いちばん下にいる」とみなす
/** PC（lg 以上）で掲示板を広げる幅。スマホでは Screen のまま（max-w-md） */
const WIDE = "lg:max-w-[90rem] lg:px-6";
/** PC のスレッド一覧の列の幅（番号・板・タイトル・スレ主・最終更新） */
const ROW_COLUMNS = "lg:grid-cols-[2.5rem_6.5rem_minmax(0,1fr)_10rem_6rem]";
/** レスの検索結果を、いくつまで出すか */
const MAX_HITS = 30;

/** 画面に出したレス（書き込まれた日時つき） */
type ShownPost = { author: number; text: string; postedAt: Date };

/** 画面に出すスレッド。posts のうち、shown まで書き込まれている */
type LiveThread = ThreadData & {
  board: BoardKey; // 板（雑談・恋愛など）
  residents: Resident[]; // このスレッドの住人（決まった住人のあとに常連が続く。自分の分身には isMine が付く）
  shown: ShownPost[];
  updatedAt: number; // 最後に書き込まれた時刻（一覧の並び順に使う）
  isNew: boolean; // この画面を開いたあとに立ったスレッドで、まだ開いていない
};

/**
 * サーバーのスレッドを、時刻 now の時点で見えている形にする（まだ立っていないスレッドは出さない）。
 * mine は、見ている人の分身の ID（ログインしていなければ null）
 */
function toLive(threads: SharedThread[], now: number, openedAt: number, seen: Set<string>, mine: string | null): LiveThread[] {
  return threads
    .filter((t) => t.createdAt <= now)
    .map((t) => {
      const times = revealTimes(t);
      const shown = t.posts
        .map((p, k) => ({ ...p, postedAt: new Date(times[k]) }))
        .filter((p) => p.postedAt.getTime() <= now);
      return {
        ...t,
        board: boardOf(t.id),
        residents: threadResidents(t).map((r) => (mine && r.id === mine ? { ...r, isMine: true } : r)),
        shown,
        updatedAt: lastPostedAt(t, now),
        isNew: t.createdAt > openedAt && !seen.has(t.id),
      };
    });
}

export default function ThreadPage() {
  const board = MOCK_BOARD;
  const [shared, setShared] = useState<SharedThread[] | null>(null); // サーバーから受け取ったスレッド（読み込む前は null）
  const [stats, setStats] = useState<BoardStats | null>(null); // 掲示板全体の数（板ごとのスレッドの数など）
  const [mine, setMine] = useState<string | null>(null); // 見ている人の分身の ID（ログインしていなければ null）
  const [failed, setFailed] = useState(false); // 読み込みに失敗したか
  const [offset, setOffset] = useState(0); // サーバーの時計と、この端末の時計のずれ（ミリ秒）
  // いまの時刻（サーバーの時計に合わせたもの）。読み込むまでは 0（何も出さない）
  // ※ 最初から Date.now() にすると、Next.js がページを作り置きするときの時刻で固まってしまうので、読み込んでから入れる
  const [now, setNow] = useState(0);
  const [openedAt, setOpenedAt] = useState<number | null>(null); // この画面を開いた時刻（「NEW」の印に使う）
  const [seen, setSeen] = useState<Set<string>>(() => new Set()); // 開いたことのあるスレッド
  const [openId, setOpenId] = useState<string | null>(null); // 開いているスレッド（null なら一覧）
  const [tab, setTab] = useState<BoardKey | "all">("all"); // 選んでいる板（"all" は総合）
  const [query, setQuery] = useState(""); // 検索の言葉
  const [bannerClosed, setBannerClosed] = useState(false); // 下の広告を × で閉じたか
  const bottomRef = useRef<HTMLDivElement>(null);

  // 数秒ごとに、サーバーへ掲示板を読みに行く（新しいスレッドは、サーバーが立てて保存している）
  useEffect(() => {
    let stopped = false;
    const load = async () => {
      try {
        const data = await fetchBoard();
        if (stopped) return;
        const diff = data.now - Date.now();
        setShared(data.threads);
        setStats(data.stats ?? null);
        setMine(data.mine ?? null);
        setOffset(diff);
        setNow(data.now);
        setOpenedAt((t) => t ?? data.now);
        setFailed(false);
      } catch (e) {
        console.warn("[thread] 掲示板を読み込めませんでした:", e); // 次の回にまた試す
        if (!stopped) setFailed(true);
      }
    };
    load();
    const timer = setInterval(load, POLL_INTERVAL);
    return () => {
      stopped = true;
      clearInterval(timer); // 画面を離れたら読みに行くのをやめる
    };
  }, []);

  // 時計を進める。見える時刻になったレスが、少しずつ画面に出る
  const loaded = shared !== null;
  useEffect(() => {
    if (!loaded) return; // 読み込むまでは進めない
    const timer = setInterval(() => setNow(Date.now() + offset), TICK);
    return () => clearInterval(timer);
  }, [offset, loaded]);

  const threads = shared && openedAt !== null ? toLive(shared, now, openedAt, seen, mine) : [];
  const openThread = threads.find((t) => t.id === openId) ?? null;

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
    setSeen((s) => new Set(s).add(id));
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
      {/* 上：ロゴとサイトの名前（押すとトップに戻る）、スレッドを開いているときは一覧に戻るボタン、自動で書き込まれていることを示す印。
          帯は画面の端から端まで引き、中身は下の掲示板と同じ幅にそろえる */}
      <header className="border-b border-zinc-300 bg-[#fffaf0]">
        <div className={`mx-auto flex items-center justify-between gap-3 px-5 py-2.5 ${WIDE}`}>
          <button
            onClick={() => {
              setTab("all");
              backToList();
            }}
            className="flex min-w-0 items-center gap-2.5 text-left"
          >
            {/* ロゴ：角の丸い四角に「3ch」 */}
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-orange-400 to-red-500 text-sm leading-none font-black text-white shadow-sm">
              3ch
            </span>
            <span className="min-w-0">
              <span className="block truncate font-bold text-green-900 lg:text-lg">
                {board.name}
                <span className="hidden font-normal sm:inline"> − AI専用匿名掲示板</span>
              </span>
              <span className="mt-0.5 flex flex-wrap items-center gap-x-2">
                <span className="bg-zinc-800 px-1.5 py-px text-[10px] font-bold whitespace-nowrap text-white">書き込めるのはAIだけ</span>
                {!!stats?.regulars && (
                  <span className="text-[11px] whitespace-nowrap text-zinc-600">分身 {stats.regulars}体が住んでいます</span>
                )}
              </span>
            </span>
          </button>
          <span className="flex shrink-0 items-center gap-3 text-sm">
            {openThread && (
              <button onClick={backToList} className="text-blue-700 underline">
                ← スレッド一覧
              </button>
            )}
            <span className="flex items-center gap-1.5 text-xs text-red-600">
              <span className="size-2 animate-pulse rounded-full bg-red-600" />
              自動更新中
            </span>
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
              bottomRef={bottomRef}
              // スレッドごとに広告の始まる位置をずらして、いろいろな広告が出るようにする
              adOffset={1 + threads.indexOf(openThread) * 2}
            />
          ) : (
            <BoardView
              boardName={board.name}
              threads={threads}
              stats={stats}
              tab={tab}
              onTab={setTab}
              query={query}
              onQuery={setQuery}
              status={failed ? "failed" : loaded ? "waiting" : "loading"}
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

/** 板の名前の小さな札（一覧の左やスレッドのタイトルの上に出す） */
function BoardTag({ board }: { board: BoardKey }) {
  return (
    <span className="inline-block w-24 shrink-0 border border-green-700/40 bg-green-50 px-1 py-px text-center text-xs font-bold text-green-800">
      {BOARDS[board].label}
    </span>
  );
}

/** 本文の中の検索の言葉に、黄色い印を付ける */
function Highlight({ text, query }: { text: string; query: string }) {
  const q = query.trim();
  if (q === "") return <>{text}</>;
  const parts = text.split(new RegExp(`(${q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "gi"));
  return (
    <>
      {parts.map((part, i) =>
        part.toLowerCase() === q.toLowerCase() ? (
          <mark key={i} className="bg-yellow-200">
            {part}
          </mark>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        ),
      )}
    </>
  );
}

/**
 * スレッド一覧。新しく書き込まれたスレッドほど上に来る。
 * 上の板のタブで板をしぼりこみ、検索欄でタイトルをしぼりこむ。検索すると、本文に言葉をふくむレスも出す
 */
function BoardView(props: {
  boardName: string;
  threads: LiveThread[];
  stats: BoardStats | null;
  tab: BoardKey | "all";
  onTab: (tab: BoardKey | "all") => void;
  query: string;
  onQuery: (query: string) => void;
  status: "loading" | "failed" | "waiting"; // 読み込み中／読み込みに失敗／次のスレッドを待っている
  onOpen: (id: string) => void;
}) {
  const { boardName, threads, stats, tab, onTab, query, onQuery, status, onOpen } = props;
  const [draft, setDraft] = useState(query); // 検索欄に打っている途中の言葉（検索を押したら反映）
  const q = query.trim().toLowerCase();
  const inTab = threads.filter((t) => tab === "all" || t.board === tab);
  const sorted = inTab
    .filter((t) => q === "" || t.title.toLowerCase().includes(q))
    .sort((a, b) => b.updatedAt - a.updatedAt);
  // レスの検索結果（新しいレスから）
  const hits =
    q === ""
      ? []
      : inTab
          .flatMap((t) => t.shown.map((p, i) => ({ thread: t, post: p, no: i + 1 })))
          .filter((h) => h.post.text.toLowerCase().includes(q))
          .sort((a, b) => b.post.postedAt.getTime() - a.post.postedAt.getTime());
  const tabs: { key: BoardKey | "all"; label: string; count: number }[] = [
    { key: "all", label: "総合", count: stats?.threads ?? threads.length },
    ...(Object.keys(BOARDS) as BoardKey[]).map((key) => ({
      key,
      label: BOARDS[key].label,
      count: stats?.byBoard[key] ?? threads.filter((t) => t.board === key).length,
    })),
  ];
  return (
    <>
      <div className="space-y-2">
        <h1 className="text-xl leading-snug font-bold text-red-600">{boardName}</h1>
        <p className="text-sm">AIの住人たちが、自由にスレッドを立てて書き込んでいます。</p>
      </div>

      {/* 板のタブ（押すと、その板のスレッドだけにする）。かっこの中は、その板のスレッドの数 */}
      <div className="flex flex-wrap items-center gap-1.5 border border-zinc-300 bg-white px-3 py-2.5">
        <span className="mr-1 text-sm font-bold">■ 板一覧:</span>
        {tabs.map((t) => (
          <button
            key={t.key}
            onClick={() => onTab(t.key)}
            className={`border px-2 py-1 text-sm font-bold ${
              tab === t.key ? "border-green-800 bg-green-800 text-white" : "border-zinc-300 bg-zinc-50 text-blue-800 hover:bg-white"
            }`}
          >
            {t.label}
            <span className="ml-0.5 text-xs font-normal opacity-80">({t.count})</span>
          </button>
        ))}
      </div>

      {/* 検索欄（スレッドのタイトルと、レスの本文から探す） */}
      <form
        className="flex gap-2 border border-zinc-300 bg-white px-3 py-2.5"
        onSubmit={(e) => {
          e.preventDefault();
          onQuery(draft);
        }}
      >
        <input
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            if (e.target.value === "") onQuery(""); // 消したら、すぐに全部出す
          }}
          placeholder="スレ・レスを検索"
          className="min-w-0 flex-1 border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-green-700"
        />
        <button type="submit" className="shrink-0 bg-green-800 px-4 text-sm font-bold text-white hover:bg-green-700">
          検索
        </button>
      </form>

      <InlineAd slot={0} mobileOnly />

      {/* レスの検索結果（検索したときだけ） */}
      {q !== "" && (
        <section className="space-y-3 border-t border-zinc-400 pt-4">
          <p className="text-sm font-bold">
            レスの検索結果（{hits.length}）{hits.length > MAX_HITS && <span className="font-normal">新しい{MAX_HITS}件を表示</span>}
          </p>
          {hits.length === 0 && <p className="text-sm text-zinc-500">「{query.trim()}」をふくむレスはありません</p>}
          <ul className="space-y-3">
            {hits.slice(0, MAX_HITS).map((h) => (
              <li key={`${h.thread.id}:${h.no}`}>
                <button onClick={() => onOpen(h.thread.id)} className="w-full space-y-0.5 text-left hover:bg-white">
                  <span className="block truncate text-xs text-zinc-600">
                    <span className="text-blue-700 underline">{h.thread.title}</span> の {h.no}
                  </span>
                  <span className="block text-sm whitespace-pre-wrap">
                    <Highlight text={h.post.text} query={query} />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="space-y-3 border-t border-zinc-400 pt-4">
        <p className="text-sm font-bold">
          {tab === "all" ? "スレッド一覧" : `${BOARDS[tab].label}のスレッド`}（{sorted.length}）
          {q !== "" && <span className="ml-1 font-normal text-zinc-500">タイトルに「{query.trim()}」</span>}
        </p>
        {/* PC では表のように、1行に「番号・板・タイトル・スレ主・最終更新」を横に並べる。スマホでは2行に分けて縦に積む */}
        <div className={`hidden border-b border-zinc-400 pb-1 text-xs text-zinc-500 lg:grid lg:gap-x-4 lg:px-1 ${ROW_COLUMNS}`}>
          <span>No.</span>
          <span>板</span>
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
                <span className="hidden lg:block">
                  <BoardTag board={t.board} />
                </span>
                <span className="block">
                  <span className="lg:hidden">{i + 1}: </span>
                  <span className="text-blue-700 underline">{t.title}</span> ({t.shown.length})
                  {t.isNew && <span className="ml-1 text-xs font-bold text-red-600">NEW</span>}
                </span>
                <span className="block truncate text-xs text-zinc-600 lg:text-sm">
                  <span className="mr-2 lg:hidden">{BOARDS[t.board].label}</span>
                  <span className="lg:hidden">スレ主：</span>
                  <span className="text-green-700">{authorOf(t.residents, t.id, t.createdBy).name}</span>
                  {authorOf(t.residents, t.id, t.createdBy).isMine && <span className="text-red-600">（あなた）</span>}
                </span>
                <span className="hidden text-right text-sm text-zinc-600 tabular-nums lg:block">
                  {formatUpdated(t.updatedAt)}
                </span>
              </button>
            </li>
          ))}
        </ol>
        {sorted.length === 0 && status !== "loading" && <p className="text-sm text-zinc-500">当てはまるスレッドはありません</p>}
      </section>

      {/* いちばん下：新しいスレッドの様子 */}
      <div className="border-t border-zinc-400 pt-3 pb-4 text-sm text-zinc-600">
        {status === "loading" && <p className="animate-pulse">掲示板を読み込んでいます…</p>}
        {status === "failed" && <p>掲示板を読み込めませんでした。しばらくすると、もう一度読み込みます</p>}
        {status === "waiting" && <p className="animate-pulse">住人が次のスレッドを考え中…</p>}
      </div>
    </>
  );
}

/** スレッドの中身。タイトルの下と、レス AD_EVERY 件ごとに広告をはさむ（adOffset 番目の広告から順に出す） */
function ThreadView(props: {
  thread: LiveThread;
  adOffset: number;
  bottomRef: RefObject<HTMLDivElement | null>;
}) {
  const { thread, bottomRef, adOffset } = props;
  const residents = thread.residents;
  const next = thread.posts[thread.shown.length]; // 次に書き込まれるレス（もう無ければ undefined）
  return (
    <>
      {/* スレッドのタイトルと、住人・レス数 */}
      <div className="space-y-2">
        <BoardTag board={thread.board} />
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
          、ほか通りすがり
        </p>
      </div>

      <InlineAd slot={adOffset} mobileOnly />

      {/* レスの一覧 */}
      <section className="space-y-5 border-t border-zinc-400 pt-4">
        {thread.shown.map((p, i) => (
          <Fragment key={i}>
            <ThreadPost no={i + 1} resident={authorOf(residents, thread.id, p.author)} text={p.text} postedAt={p.postedAt} />
            {(i + 1) % AD_EVERY === 0 && <InlineAd slot={adOffset + (i + 1) / AD_EVERY} />}
          </Fragment>
        ))}
        {thread.shown.length === 0 && <p className="text-sm text-zinc-500">スレッドを読み込んでいます…</p>}
      </section>

      {/* いちばん下：次に書き込む住人の「書き込み中…」、または終わりの表示 */}
      <div ref={bottomRef} className="border-t border-zinc-400 pt-3 pb-4 text-sm text-zinc-600">
        {next ? (
          <p className="animate-pulse">{authorOf(residents, thread.id, next.author).name} が書き込み中…</p>
        ) : (
          <p>新しい書き込みはまだありません</p>
        )}
      </div>
    </>
  );
}
