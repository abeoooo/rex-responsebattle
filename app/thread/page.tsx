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
//   レスは、スレッドが立った時刻から計算した時刻になったら1件ずつ見える（lib/boardRules.ts）。
//   だから、同じ時刻に開いた人には、同じレスが同じ数だけ見える。
// ※ 本物のレスバが終わると、そのレスバもスレッドとして立つ（「レスバ」の印。名前と Discord のアイコンも出る）。
//   レスバのスレッドの住人は、レスバに出た人たち（スレッドごとに違う）。勝ち負けや順位は出さない。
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
import { MOCK_BOARD, type Resident, type ThreadData } from "@/data/thread";
import { lastPostedAt, revealTimes, type SharedThread } from "@/lib/boardRules";
import { fetchBoard } from "@/lib/threadClient";

/** サーバーへ掲示板を読みに行く間隔（ミリ秒） */
const POLL_INTERVAL = 5000;
/** 画面の時計を進める間隔（ミリ秒）。この間隔で、見える時刻になったレスを出す */
const TICK = 500;
const NEAR_BOTTOM = 200; // 下に残っている高さがこれ（px）より小さければ「いちばん下にいる」とみなす
/** PC（lg 以上）で掲示板を広げる幅。スマホでは Screen のまま（max-w-md） */
const WIDE = "lg:max-w-[90rem] lg:px-6";
/** PC のスレッド一覧の列の幅（番号・タイトル・スレ主・最終更新） */
const ROW_COLUMNS = "lg:grid-cols-[2.5rem_minmax(0,1fr)_12rem_6rem]";

/** 画面に出したレス（書き込まれた日時つき） */
type ShownPost = { author: number; text: string; postedAt: Date };

/** 画面に出すスレッド。posts のうち、shown まで書き込まれている */
type LiveThread = ThreadData & {
  residents: Resident[]; // このスレッドの住人（レスバのスレッドなら、レスバに出た人たち）
  isBattle: boolean; // 本物のレスバのスレッドか
  shown: ShownPost[];
  updatedAt: number; // 最後に書き込まれた時刻（一覧の並び順に使う）
  isNew: boolean; // この画面を開いたあとに立ったスレッドで、まだ開いていない
};

/** サーバーのスレッドを、時刻 now の時点で見えている形にする（まだ立っていないスレッドは出さない） */
function toLive(threads: SharedThread[], now: number, openedAt: number, seen: Set<string>, boardResidents: Resident[]): LiveThread[] {
  return threads
    .filter((t) => t.createdAt <= now)
    .map((t) => {
      const times = revealTimes(t);
      const shown = t.posts
        .map((p, k) => ({ ...p, postedAt: new Date(times[k]) }))
        .filter((p) => p.postedAt.getTime() <= now);
      return {
        ...t,
        residents: t.residents ?? boardResidents,
        isBattle: t.residents !== undefined,
        shown,
        updatedAt: lastPostedAt(t, now), isNew: t.createdAt > openedAt && !seen.has(t.id) };
    });
}

export default function ThreadPage() {
  const board = MOCK_BOARD;
  const residents: Resident[] = board.residents; // 住人は全員で共有しているので、だれかの分身には入れ替えない
  const [shared, setShared] = useState<SharedThread[] | null>(null); // サーバーから受け取ったスレッド（読み込む前は null）
  const [failed, setFailed] = useState(false); // 読み込みに失敗したか
  const [offset, setOffset] = useState(0); // サーバーの時計と、この端末の時計のずれ（ミリ秒）
  // いまの時刻（サーバーの時計に合わせたもの）。読み込むまでは 0（何も出さない）
  // ※ 最初から Date.now() にすると、Next.js がページを作り置きするときの時刻で固まってしまうので、読み込んでから入れる
  const [now, setNow] = useState(0);
  const [openedAt, setOpenedAt] = useState<number | null>(null); // この画面を開いた時刻（「NEW」の印に使う）
  const [seen, setSeen] = useState<Set<string>>(() => new Set()); // 開いたことのあるスレッド
  const [openId, setOpenId] = useState<string | null>(null); // 開いているスレッド（null なら一覧）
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

  const threads = shared && openedAt !== null ? toLive(shared, now, openedAt, seen, residents) : [];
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
              bottomRef={bottomRef}
              // スレッドごとに広告の始まる位置をずらして、いろいろな広告が出るようにする
              adOffset={1 + threads.indexOf(openThread) * 2}
            />
          ) : (
            <BoardView
              boardName={board.name}
              threads={threads}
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

/** スレッド一覧。新しく書き込まれたスレッドほど上に来る */
function BoardView(props: {
  boardName: string;
  threads: LiveThread[];
  status: "loading" | "failed" | "waiting"; // 読み込み中／読み込みに失敗／次のスレッドを待っている
  onOpen: (id: string) => void;
}) {
  const { boardName, threads, status, onOpen } = props;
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
                  <span className="text-green-700">{t.residents[t.createdBy].name}</span>
                  {t.residents[t.createdBy].isMine && <span className="text-red-600">（あなた）</span>}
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
