// このファイルは何をするか：
// バトル画面（/battle）。/api/battle を呼んでレスバを受け取り、発言を1つずつSNS風の画面に出していく。
// 画面は押して行き来する（ページは変わらず、この中で切り替える）：
//   1. ホーム（タイムライン）… おすすめ／フォロー中。レスバの最初のつぶやきが流れてくる。関係ない投稿や広告も混ざる
//      おすすめには、ほかの人たちの今までのレスバ（/api/battles）も流れる。押すと、そのレスバの言い合いが全部読める
//   2. スレッド … 最初のつぶやきをポストすると、そのまま開く（タイムラインのレスバを押しても開く）。
//      レスバが届いてから、レスが少しずつ増えていく（届くまでは「返事を考えています」を出す）
//   3. 投稿の詳細 … スレッドの発言を押すと開く。その発言への返信（次の発言・審判・観客のコメント）が見られる
//   下のナビゲーションからは、見つける（トレンド入り）・通知・メッセージ（components/SnsPanels.tsx）、
//   プロフィール（components/ProfilePanel.tsx）も開ける。投稿のアイコンや名前を押しても、その人のプロフィールが開く
//   「掲示板」だけはページごと /thread へ移る。掲示板の「← タイムラインに戻る」で帰ってくると、出ていく前の画面・レスの進み具合に戻る
//   タイムラインとトレンドには、掲示板でいま伸びているスレッドを「3ch速報」のまとめ投稿として流す（lib/boardMatome.ts）。押すと掲示板でそのスレッドが開く
// 発言のいいね・リポスト・表示回数は、投稿した瞬間は0で、そこから不規則な間隔でまとめて増えていく（1 → 3 → 7 のように）。
// 全部終わったら、右下の「結果を見る」で勝敗画面（/winner）へ進む。
// PC の待機画面から始めたレスバ（部屋のレスバ）は、終わったあと投票で勝者を決める（components/VotePanel.tsx）。
// 投票の欄は、スレッドのいちばん下（コミュニティーノートの下）に出すので、上の発言を読み返しながら投票できる。
// 右下のボタンは「投票する」になり、押すとスレッドの投票の欄まで移動する。
// 投票が締め切られたら（時間切れ・PC の「今すぐ結果発表」）、どの端末も自動で勝敗画面（/winner）へ進み、結果を同時に見る。
// 締め切ったあとに勝敗画面の「レスバを見返す」で戻ってきたときは、自動では移らない（右下の「結果を見る」で勝敗画面へ）。
// PC で見ているとき（右の列があるとき）は、観客がスマホで見に来られる QR コードを右の列に出す（/watch）。
// レスバに出るのは2〜4人。3〜4人のときは乱戦で、発言ごとに「言い返した相手」（turn.target）への返信として出す。
// 「自分」（ホームの左上のアイコン・通知・いいね欄）は、プレイヤー1 として見せる。
// PC の待機画面から始めたときは、受け取ったレスバを部屋にも送る（lib/sharedBattle.ts）。部屋に参加したスマホは、
// 結果画面でそれを待っていて、届いたらこの画面を開く（スマホではレスバを作らず、届いたものをそのまま同じように出す）。
// 発言は、どの端末も「PC がスレッドを開いた時刻 + 番号 × TURN_INTERVAL_MS」に出すので、PC とスマホで同時に出る。
// PC はスレッドを開いた時刻を部屋に送り、スマホはそれを1秒ごとに見に行く（端末ごとの時計のズレはサーバーの時計で直す）。
// スマホは、PC が開始を押したらすぐこの画面に来て、スレッドを開いた状態で待つ。PC は、レスバができる前から
// 「出る人」と「最初のつぶやき」を部屋に送るので、AI が作っている間も、スマホに同じつぶやきと「返事を考えています」が出る。
// 見るだけモード（URL に ?browse=1。lib/browseMode.ts）：待機画面の「Disstter を見る」から開く。
//   ポストする欄を出さず、レスバも作らない（AI を呼ばない）。タイムラインに、ほかの人たちの今までのレスバを多めに流す。
//   スマホで見ている間に会場でレスバが始まったら、結果画面（/result）に戻る（そこから、いつもどおりこの画面のレスバへ移る）。
//   ここから掲示板へ移っていても同じように戻す（components/RoomStartWatcher.tsx）。
//   見るだけモードと本番のレスバでは、画面を作り直す（BattlePage の key）ので、状態は混ざらない。
// スマホとパソコンで見た目を変える：スマホは下にナビゲーション、パソコン（画面が広いとき）は
// 左にナビゲーション・右にトレンドの列を出す（components/DesktopSidebars.tsx）。

"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import CommunityNote, { SHOW_DELAY_MS as NOTE_DELAY_MS } from "@/components/CommunityNote";
import { AdPostView, FillerPost, SimplePost } from "@/components/FillerPost";
import { LeftSidebar, RightSidebar } from "@/components/DesktopSidebars";
import FocusPost from "@/components/FocusPost";
import JudgePost from "@/components/JudgePost";
import { MAX_GROW_MS, growthAt, grown, hitTurns, turnCounts } from "@/components/likes";
import { InteractionsContext, type Interactions } from "@/components/PostInteractions";
import ProfilePanel, { type ProfileUser } from "@/components/ProfilePanel";
import { PullIndicator, usePullToRefresh } from "@/components/PullToRefresh";
import ReplyPost from "@/components/ReplyPost";
import SearchPanel, { type SearchUser } from "@/components/SearchPanel";
import { DmPanel, ExplorePanel, MessagesPanel, NotificationsPanel, type BattleNotification, type NotificationActor } from "@/components/SnsPanels";
import Screen from "@/components/Screen";
import UserIcon from "@/components/UserIcon";
import { VotePanel, useRoomVote } from "@/components/VotePanel";
import {
  AD_POSTS,
  COMMON_PAST_POSTS,
  FILLER_POSTS,
  FOR_YOU_TRENDS,
  HACKZ,
  HACKZ_POSTS,
  NEWS_TRENDS,
  PAST_POSTS,
  PLAYER_PAST_POSTS,
  SEARCH_LINES_TAG,
  SEARCH_LINES_WORD,
  SPECTATOR_REPLIES,
  SPORTS_TRENDS,
  TRENDING_TRENDS,
  USER_BIOS,
  type Trend,
} from "@/components/timelineFillers";
import { useGame } from "@/context/GameContext";
import { GUEST_AVATAR, isBrowseSearch } from "@/lib/browseMode";
import {
  fetchRoomProgress,
  getBattleRoomCode,
  getWatchRoomCode,
  sendThreadOpenedAt,
  shareBattleToRoom,
  sharePendingToRoom,
} from "@/lib/roomClient";
import { FIRST_TURN_DELAY_MS, TURN_INTERVAL_MS, turnDueAt } from "@/lib/sharedBattle";
import { PLAYER_BANNER, PLAYER_BG, PLAYER_HANDLES, colorOf, playerOfHandle } from "@/lib/players";
import { ROUNDS } from "@/lib/prompt";
import ThemeStyle from "@/components/ThemeStyle";
import RoomStartWatcher from "@/components/RoomStartWatcher";
import SettingsPanel from "@/components/SettingsPanel";
import { postCountLabel, tl, useLang, useSettings } from "@/lib/settings";
import PostActions from "@/components/PostActions";
import { PostMenuContext, PostMenuSheet, PostMenuButton, fillerCounts, quotesOfPost, repliesOfPost, simpleCounts, type PostMeta } from "@/components/PostMenu";
import { agoLabel, isSameBattle, type PastBattle } from "@/lib/pastBattles";
import { matomeText, pickMatome, type MatomeItem } from "@/lib/boardMatome";
import { fetchBoard } from "@/lib/threadClient";
import type { Battle, PlayerIndex, Turn } from "@/types";

const WATCH_POLL_MS = 1000; // スマホが、PC がスレッドを開いたかを見に行く間隔

/** useSyncExternalStore 用。sessionStorage と URL は、この画面を開いているあいだは変わらないので、見張らなくてよい */
const noSubscribe = () => () => {};
/** 投票する部屋のコード。スマホは見ている部屋、PC は待機画面から始めた部屋（見本のバトルは部屋を使わないので null） */
const voteRoomCode = () => getWatchRoomCode() ?? (new URLSearchParams(window.location.search).has("demo") ? null : getBattleRoomCode());
/** PC のときだけ、観客がスマホで見に来る入口（/watch）の URL */
const watchUrlForPc = () => {
  const code = getWatchRoomCode() ? null : voteRoomCode();
  return code ? `${window.location.origin}/watch?room=${code}` : null;
};
/** いまの時刻。画面を押したときの処理（go）から使う（描画中には呼ばない） */
const clockNow = () => Date.now();
const HANDLES = PLAYER_HANDLES; // 分身の @ID（プレイヤー1〜4。lib/players.ts）
const SPECTATORS_PER_POST = 3; // 投稿の詳細に出す観客のコメントの数
const GROW_MS = MAX_GROW_MS; // 投稿してから、いいね等が伸びきるまでの時間（伸び方は components/likes.ts）
const JUDGE_REPLY_MS = 3000; // 投稿してから、審判の返信が付くまでの時間
const TICK_MS = 400; // いいね等の数字を更新する間隔
/**
 * 関係ない投稿の時刻。ふだんは FILLER_TIMES の順だが、いいねが多い投稿は、その数が付くくらい前の時刻にする
 * （「2分前」に1,000いいね、のような嘘っぽさをなくす。おすすめは時系列ではないので、並びの時刻は前後してよい）
 */
const fillerTimeOf = (f: number, likes: number) => {
  const oldest = (label: string) => FILLER_TIMES.indexOf(label);
  const min = likes >= 1500 ? oldest("半日前") : likes >= 700 ? oldest("3時間") : likes >= 300 ? oldest("1時間") : likes >= 100 ? oldest("15分") : 0;
  return FILLER_TIMES[Math.max(f, min)] ?? FILLER_TIMES[FILLER_TIMES.length - 1];
};
const FILLER_TIMES = ["2分", "5分", "8分", "12分", "15分", "20分", "27分", "34分", "42分", "49分", "56分", "1時間", "1時間半", "2時間", "3時間", "4時間", "5時間", "6時間", "8時間", "半日前", "昨日", "昨日", "2日前", "3日前"]; // タイムラインの関係ない投稿の時間

// プロフィールを開く人：番号 = レスバに出た人（0〜3）、それ以外は @ID（"@judge" = 審判、ほかは関係ない投稿の人など）
type Who = PlayerIndex | string;
// レスバと関係ない人たち（タイムラインの投稿・広告・観客）。@ID からプロフィールを作るのに使う
const OTHER_USERS: { name: string; handle: string; icon: string; iconUrl?: string }[] = [
  HACKZ,
  ...[...FILLER_POSTS, ...AD_POSTS, ...SPECTATOR_REPLIES].map(({ name, handle, icon }) => ({ name, handle, icon })),
];
// 検索できるトレンドのワード（投稿のIDに番号で入れる）
const SEARCH_WORDS = [...new Set([...FOR_YOU_TRENDS, ...TRENDING_TRENDS, ...NEWS_TRENDS, ...SPORTS_TRENDS].map((t) => t.name))];
const SEARCH_POSTS_PER_WORD = 10; // 1つのワードの検索結果に出す投稿の数
/** タイムラインに流す、掲示板（3ちゃんねる）のまとめ投稿の数と、そのアカウント */
const MATOME_COUNT = 3;
const MATOME_ACCOUNT = { name: "3ch速報", handle: "@3ch_sokuho", icon: "3" };
const HACKZ_TIMES = ["1時間", "5時間", "12月17日", "12月14日", "12月10日", "12月6日", "12月1日", "11月25日", "11月18日"]; // ハックツの投稿の日時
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
  | { name: "pastThread"; index: number } // ほかの人の今までのレスバ（pastBattles の index 番目）
  | { name: "detail"; post: PostMeta; from?: View } // 観客・一般の人の投稿の詳細（返信が見られる）。from = 開く前の画面（戻る先）
  | { name: "quotes"; post: PostMeta } // その投稿を引用したポスト
  | { name: "explore" }
  | { name: "notifications" }
  | { name: "messages" }
  | { name: "bookmarks" } // ブックマークしたポストの一覧（下のナビゲーションのタブ）
  | { name: "settings" } // 設定（テーマ・言語）。下のナビゲーションの歯車から開く
  | { name: "dm"; index: number }
  | { name: "profile"; who: Who }
  | { name: "search"; query: string }; // トレンドのワードの検索結果
// 掲示板へ移る前の状態を置いておく sessionStorage の名前と、その中身
const RETURN_KEY = "battle-return";
type ReturnSnapshot = {
  key: string;
  view: View;
  homeTab: HomeTab;
  startedAt: number | null;
  threadAt: number | null;
  shown: number;
  appearedAt: number[];
  seenNotifs: number;
  likedIds: string[];
  repostedIds: string[];
  followingIds: string[];
  bookmarks: PostMeta[];
  reportedIds: string[];
  scrollY: number;
};
// 下のナビゲーションから開く画面と、その見出し
const TAB_TITLES: Partial<Record<View["name"], string>> = { explore: "見つける", notifications: "通知", messages: "メッセージ", bookmarks: "ブックマーク" };
type HomeTab = "recommend" | "following";
const HOME_TABS: { key: HomeTab; label: string }[] = [
  { key: "recommend", label: "おすすめ" },
  { key: "following", label: "フォロー中" },
];

// SNSアプリっぽい文字（パソコン・スマホに最初から入っている文字を使う）
const SNS_FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, "Hiragino Sans", "Noto Sans JP", sans-serif';
// 下のナビゲーション（左から ホーム・見つける・通知・メッセージ・プロフィール）。icon は SVG の線の形
const NAV: { view: "home" | "explore" | "notifications" | "messages" | "bookmarks" | "profile" | "settings" | "board"; label: string; icon: string }[] = [
  { view: "home", label: "ホーム", icon: "M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" },
  { view: "explore", label: "見つける", icon: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4" },
  { view: "notifications", label: "通知", icon: "M6 9a6 6 0 0 1 12 0c0 6 2 7 2 7H4s2-1 2-7M10 20a2 2 0 0 0 4 0" },
  { view: "messages", label: "メッセージ", icon: "M3 6h18v12H3zM3 6l9 7 9-7" },
  { view: "bookmarks", label: "ブックマーク", icon: "M6 3h12v18l-6-4-6 4z" }, // しおり。押すと、ブックマークしたポストの一覧
  { view: "profile", label: "プロフィール", icon: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0" },
  { view: "settings", label: "設定", icon: "M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20zM8 12h.01M12 12h.01M16 12h.01" }, // 〇の中に三点リーダー。押すと設定画面（テーマ・言語）
  { view: "board", label: "掲示板", icon: "M4 5h16v11H8l-4 4z" }, // 押すと /thread（掲示板）へ移る。画面の切り替えではない
];
// いまの画面のとき、下のナビゲーションのどれを光らせるか
const NAV_OF: Record<View["name"], (typeof NAV)[number]["view"]> = {
  bookmarks: "bookmarks",
  settings: "settings",
  home: "home",
  thread: "home",
  post: "home",
  pastThread: "home",
  detail: "home",
  quotes: "home",
  explore: "explore",
  notifications: "notifications",
  messages: "messages",
  dm: "messages",
  profile: "profile",
  search: "explore",
};


/**
 * 最初のつぶやき（1レス目）を打つ欄。ホームの一番上に出す（打つ前だけ）。
 * 「ポストする」を押すと、そのつぶやきがレスバの1レス目になり、2レス目以降は AI が返す。
 */
function OpeningComposer({ name, onSubmit }: { name: string; onSubmit: (text: string) => void }) {
  const lang = useLang();
  const [text, setText] = useState("");
  const trimmed = text.trim();
  const MAX = 60;
  const ratio = Math.min(text.length / MAX, 1); // 文字数の輪（ぐるっと回る印）の割合
  const RING = 2 * Math.PI * 9; // 輪の円周（半径9）
  return (
    <div className="flex gap-3 border-b border-[#2f3336] px-4 pt-3">
      <UserIcon handle="@player1" icon={name.slice(0, 1)} color="bg-[#f4212e]" size={40} textClass="text-base" />
      <div className="min-w-0 flex-1 pb-3">
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={MAX}
          rows={2}
          placeholder={tl(lang, "いまどうしてる？")}
          className="w-full resize-none bg-transparent pt-2 text-[20px] leading-snug text-[#e7e9ea] outline-none placeholder:text-[#71767b]"
        />
        <div className="flex items-center justify-end gap-3 pt-2">
          {/* 文字数の輪（残りが少なくなると見てわかる） */}
          <svg viewBox="0 0 24 24" className="h-6 w-6 -rotate-90" aria-label={`${text.length}/${MAX}文字`}>
            <circle cx="12" cy="12" r="9" fill="none" stroke="#2f3336" strokeWidth="2.5" />
            <circle cx="12" cy="12" r="9" fill="none" stroke="#1d9bf0" strokeWidth="2.5" strokeDasharray={`${RING * ratio} ${RING}`} />
          </svg>
          <button
            type="button"
            disabled={trimmed.length === 0}
            onClick={() => onSubmit(trimmed)}
            className="rounded-full bg-[#1d9bf0] px-5 py-2 text-[15px] font-bold text-white active:bg-[#1a8cd8] disabled:opacity-50"
          >
            {tl(lang, "ポストする")}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function BattlePage() {
  // URL を読む部品（BattleByMode）は Suspense で囲む。Next.js の決まりで、囲まないと本番ビルドが通らない
  // （サーバーで先に作っておくときは URL の ? 以降が分からないので、ここから下はブラウザで作る。もともとブラウザで開くまで何も出さない画面）
  return (
    <Suspense fallback={null}>
      <BattleByMode />
    </Suspense>
  );
}

/** URL を見て、見るだけモードか本番のレスバかを決めて出す */
function BattleByMode() {
  // 見るだけモードか（URL に ?browse=1）。
  // window.location ではなく useSearchParams で読む：結果画面からボタンで移ってきた瞬間は、window.location がまだ前の画面の URL のままで、
  // 「見るだけモードではない」と読み違える（すると、レスバが無いのでトップへ戻されてしまう）
  const browse = isBrowseSearch(useSearchParams().toString());
  // key を変える：見るだけモードと本番のレスバで、画面を最初から作り直す。
  // この Next.js は前の画面の状態を残すので（next.config の cacheComponents）、そのままだと、見るだけモードで開いていた画面
  // （開いていたスレッドなど）が、本番のレスバに持ち越されてしまう
  return <BattleScreen key={browse ? "browse" : "battle"} browse={browse} />;
}

function BattleScreen({ browse }: { browse: boolean }) {
  const router = useRouter();
  const game = useGame();
  const { myAvatar, loaded, setOpening, setBattle } = game;
  // 見るだけモードでは、自分のレスバは無いものとして扱う（前のレスバが残っていても使わない。書き換えもしない）。
  // 「自分」は、診断した人ならその分身、していない人（PC の待機画面から開いた人）はゲスト
  const browseAvatars = useMemo(() => [myAvatar ?? GUEST_AVATAR], [myAvatar]);
  const avatars = browse ? browseAvatars : game.avatars;
  const opening = browse ? null : game.opening;
  const battle = browse ? null : game.battle;
  const isGuest = browse && !myAvatar; // 診断していない人が見ている
  // 部屋のレスバか（終わったら投票）。sessionStorage を読むので、ブラウザで開いてから確かめる（サーバーでは null）。
  // 見るだけモードでは、部屋とは関係なく見せる（投票も、観客用の QR も出さない）
  const voteRoom = useSyncExternalStore(noSubscribe, () => (browse ? null : voteRoomCode()), () => null);
  const watchUrl = useSyncExternalStore(noSubscribe, () => (browse ? null : watchUrlForPc()), () => null);
  const isWatcher = useSyncExternalStore(noSubscribe, () => !browse && getWatchRoomCode() !== null, () => false); // スマホ（PC のレスバを見ている側）か
  // 見るだけモードで、前の画面に戻れるか（スマホの結果画面から来たとき。PC の待機画面からは別のタブで開くので、戻る先が無い）
  const canGoBack = useSyncExternalStore(noSubscribe, () => window.history.length > 1, () => false);
  const [error, setError] = useState<string | null>(null);
  // ほかの人たちの今までのレスバ（タイムラインに流す）。取れなくても画面は普通に出す
  const [pastFetched, setPastFetched] = useState<{ at: number; list: PastBattle[] }>({ at: 0, list: [] });
  useEffect(() => {
    fetch(browse ? "/api/battles?all=1" : "/api/battles") // 見るだけモードでは、多めにもらう
      .then((res) => (res.ok ? res.json() : []))
      .then((list) => setPastFetched({ at: Date.now(), list: Array.isArray(list) ? list : [] }))
      .catch(() => setPastFetched({ at: Date.now(), list: [] }));
  }, [browse]);
  // 掲示板（3ちゃんねる）でいま伸びているスレッド。「3ch速報」のまとめ投稿としてタイムラインとトレンドに流す。取れなくても画面は普通に出す
  const [matome, setMatome] = useState<{ at: number; items: MatomeItem[] }>({ at: 0, items: [] });
  useEffect(() => {
    fetchBoard()
      .then((data) => setMatome({ at: data.now, items: pickMatome(data.threads, data.now, MATOME_COUNT) }))
      .catch((e) => console.warn("[battle] 掲示板を読み込めませんでした:", e));
  }, []);
  const [shown, setShown] = useState(0); // 表示済みの発言数
  const [view, setView] = useState<View>({ name: "home" }); // いま表示している画面
  const viewRef = useRef(view); // レスバが届いたときに、いまどの画面を見ているかを知るため（届く処理は前の画面の値を持っている）
  useEffect(() => {
    viewRef.current = view;
  }, [view]);
  const [homeTab, setHomeTab] = useState<HomeTab>("recommend"); // ホームのタブ
  const [startedAt, setStartedAt] = useState<number | null>(null); // バトルを受け取った時刻（投稿時刻の表示用）
  // スレッドが開かれた時刻（この端末の時計）。開くまではレスを増やさず、開いたらここから TURN_INTERVAL_MS ごとに出す。
  // PC は自分が開いた時刻、スマホは PC が開いた時刻
  const [threadAt, setThreadAt] = useState<number | null>(null);
  const [serverOffset, setServerOffset] = useState<number | null>(null); // PC：この端末とサーバーの時計の差（レスバを部屋に送れたら入る）
  const announced = useRef(false); // PC：スレッドを開いた時刻を、部屋に送ったか
  const [appearedAt, setAppearedAt] = useState<number[]>([]); // 各発言が画面に出た時刻（いいね等を伸ばすのに使う）
  const [now, setNow] = useState(0); // いまの時刻（TICK_MS ごとに更新）
  const [seenNotifs, setSeenNotifs] = useState(0); // 通知画面で見た通知の数（これより多い分が青い丸の数）
  const [likedIds, setLikedIds] = useState<string[]>([]); // 自分がいいねした投稿のID（新しい順）
  const [repostedIds, setRepostedIds] = useState<string[]>([]); // 自分がリポストした投稿のID（新しい順）
  const [followingIds, setFollowingIds] = useState<string[]>([]); // 自分がフォローした人の @ID
  const requested = useRef(false);
  // 三点リーダーのメニュー（開いている投稿・ブックマーク・通報。この画面の中だけで覚える）
  const [menuMeta, setMenuMeta] = useState<PostMeta | null>(null);
  const [bookmarks, setBookmarks] = useState<PostMeta[]>([]); // ブックマークした投稿（新しいものが上）
  // 自分のプロフィールを編集した自己紹介（名前は変えられない）。なければ、初期の内容を使う
  const [myBio, setMyBio] = useState<string | null>(null);
  // プルトゥリフレッシュ（引っ張りの動き）。回るマークは、タブ（ヘッダー）の下に出す
  const pullToRefresh = usePullToRefresh();
  const [reportedIds, setReportedIds] = useState<string[]>([]);
  const openMenu = setMenuMeta; // 投稿のメニューを開く（setState は毎回同じ関数なので、そのまま渡す）
  const bottomRef = useRef<HTMLDivElement>(null); // スレッドのいちばん下（自動スクロール用）
  const settings = useSettings(); // テーマ・言語（設定画面で変える）

  // バトルを API から取得
  const fetchBattle = useCallback(async () => {
    if (!avatars || !opening) return;
    setError(null);
    try {
      const res = await fetch("/api/battle", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // share … ほかの人のタイムラインに流すために保存するか。見本のバトル（/battle/demo から来たとき）は保存しない
        body: JSON.stringify({ avatars, opening, share: !new URLSearchParams(window.location.search).has("demo") }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "エラーが発生しました");
      setStartedAt(Date.now());
      setBattle(data as Battle);
      // スレッド（か発言の詳細）を見ながら待っていたら、届いたこの時刻からレスを増やし始める
      // （開いた時刻から数えると、待っていた分のレスが一度にまとめて出てしまうため）
      const v = viewRef.current.name;
      if ((v === "thread" || v === "post") && !getWatchRoomCode()) setThreadAt((at) => at ?? clockNow());
      // 部屋のスマホにも同じレスバを見せる（送れなくても、PC の画面はそのまま進める）
      const roomCode = getBattleRoomCode();
      if (roomCode) shareBattleToRoom(roomCode, { opening, battle: data as Battle }).then(setServerOffset, () => {});
    } catch (e) {
      setError(e instanceof Error ? e.message : "エラーが発生しました");
    }
  }, [avatars, opening, setBattle]);

  useEffect(() => {
    if (!loaded) return;
    if (!avatars) {
      router.replace("/");
      return;
    }
    if (!opening) return; // 最初のつぶやきを打つまでは作らない（打つ画面を出す）
    if (getWatchRoomCode()) return; // スマホ（PC から届いたレスバを見ている）では作らない
    // まだバトルがない、または前の設定（レスが少ないとき）に作ったバトルが残っていたら、作り直す
    if ((!battle || battle.turns.length < ROUNDS * 2) && !requested.current) {
      requested.current = true; // 二重に呼ばないようにする
      fetchBattle();
    }
  }, [loaded, avatars, opening, battle, fetchBattle, router]);

  // 発言を1つずつ表示（最初のつぶやきだけ出して、スレッドが開かれるまでは続きを出さない）。
  // 2つ目からは、スレッドが開かれた時刻から決まった時刻に出す。途中から見始めたときは、出ているはずの発言をまとめて出す
  useEffect(() => {
    if (!battle || shown >= battle.turns.length) return;
    const count = battle.turns.length;
    const firstDelay = getWatchRoomCode() ? 0 : FIRST_TURN_DELAY_MS; // スマホは、届いたらすぐ1レス目を出す
    const due = shown === 0 ? Date.now() + firstDelay : turnDueAt(shown, threadAt);
    if (due === null) return;
    const timer = setTimeout(() => {
      const t = Date.now();
      const times = [shown === 0 ? t : due]; // 各発言が出た時刻（いいね等の伸び方を、PC とスマホでそろえる）
      for (let n = shown + 1; n < count; n++) {
        const next = turnDueAt(n, threadAt);
        if (next === null || next > t) break;
        times.push(next);
      }
      setAppearedAt((a) => [...a, ...times]);
      setNow(t);
      setShown(shown + times.length);
    }, Math.max(0, due - Date.now()));
    return () => clearTimeout(timer);
  }, [battle, shown, threadAt]);

  // スマホ：PC の進み具合を、1秒ごとに見に行く（レスバと、PC がスレッドを開いた時刻がそろったら止める）。
  //   レスバができる前 … PC が打った最初のつぶやきを出す（下に「返事を考えています」）
  //   レスバができたら … それを受け取って、PC と同じタイミングで発言を出す
  useEffect(() => {
    const code = getWatchRoomCode();
    if (browse || !code || (battle && threadAt !== null)) return; // 見るだけモードでは、部屋のレスバを受け取らない
    const timer = setInterval(() => {
      fetchRoomProgress(code)
        .then(({ watched, pending }) => {
          if (watched) {
            if (!battle) {
              setOpening(watched.shared.opening);
              setBattle(watched.shared.battle);
            }
            if (watched.threadAt != null) setThreadAt(watched.threadAt);
          } else if (pending && pending.opening !== opening) {
            setOpening(pending.opening);
          }
        })
        .catch(() => {}); // 一時的な通信エラーは無視して、次の回でやり直す
    }, WATCH_POLL_MS);
    return () => clearInterval(timer);
  }, [browse, battle, threadAt, opening, setOpening, setBattle]);

  // スマホ：開いたらすぐスレッドを出す（PC と同じ画面。タイムラインからスレッドを押す手間をなくす）
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- スマホかどうかは、ブラウザで開いてからしかわからない
    if (!browse && getWatchRoomCode()) setView((v) => (v.name === "home" ? { name: "thread" } : v));
  }, [browse]);

  // PC（部屋のレスバ）：レスバができる前に、出る人と最初のつぶやき（まだなら null）を部屋に送る。
  // スマホはこれを見て、AI がレスバを作っている間も、PC と同じ画面（最初のつぶやきと「返事を考えています」）を出す
  useEffect(() => {
    const code = getBattleRoomCode();
    if (browse || !code || getWatchRoomCode() || !avatars || battle) return;
    sharePendingToRoom(code, { avatars, opening }).catch(() => {}); // 送れなくても、PC の画面はそのまま進める
  }, [browse, avatars, opening, battle]);

  // PC：スレッドを開いたら、その時刻（サーバーの時計に直したもの）を部屋に送る（スマホがこれに合わせる）。
  // レスバを部屋に送れたあとで送る（送れていなければ、スマホにはレスバ自体が届いていない）。送れなかったら3回までやり直す
  useEffect(() => {
    const code = getBattleRoomCode();
    if (threadAt === null || serverOffset === null || !code || getWatchRoomCode() || announced.current) return;
    announced.current = true;
    (async () => {
      for (let i = 0; i < 3; i++) {
        try {
          await sendThreadOpenedAt(code, threadAt + serverOffset);
          return;
        } catch {
          await new Promise((resolve) => setTimeout(resolve, 1000));
        }
      }
    })();
  }, [threadAt, serverOffset]);

  // 部屋のレスバ：最後の発言が出たら、投票の様子を見に行く（スレッドのいちばん下に投票の欄を出す）
  const allShown = !!battle && battle.turns.length >= ROUNDS * 2 && shown >= battle.turns.length;
  const { state: vote, refresh: refreshVote } = useRoomVote(allShown, voteRoom, opening);
  const votingOpen = vote.phase === "open"; // 投票を受け付けている
  // 投票の欄は、コミュニティーノートが出るのと同じタイミングで、その下に出す（先に出すと、あとから出るノートに押し下げられる）
  const [noteShown, setNoteShown] = useState(false);
  useEffect(() => {
    if (!allShown) return;
    const timer = setTimeout(() => setNoteShown(true), NOTE_DELAY_MS + 100);
    return () => clearTimeout(timer);
  }, [allShown]);
  const voting = votingOpen && noteShown; // 投票の欄を出している
  // 投票中に締め切られたら、みんなで同時に結果を見るため、自動で勝敗画面へ（「投票中 → 締め切り」に変わった瞬間だけ）。
  // 締め切ったあとに勝敗画面の「レスバを見返す」から来たときや、隠しておいた画面に戻ってきたときは、移らない（見返せるように）
  const prevVotePhase = useRef(vote.phase);
  useEffect(() => {
    const prev = prevVotePhase.current;
    prevVotePhase.current = vote.phase;
    if (prev === "open" && vote.phase === "closed") router.push("/winner");
  }, [vote.phase, router]);
  // 投票の欄が出たとき、欄が見えるまでスクロールする。
  //   PC … 会場の画面なので、残り時間と票の数が見えるように、いつも動かす
  //   スマホ … スレッドの下のほうを見ていた人（流れを追っていた人）だけ。上のほうを読み返している人は、動かさない
  //            （最後の発言の下にコミュニティーノートがあるので、そのぶん余裕を見る）
  useEffect(() => {
    if (!voting || view.name !== "thread") return;
    if (!isWatcher || window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 900) {
      document.getElementById("vote")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    // 欄が出た1回だけ（view が変わったときには動かさない）
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voting]);

  // いいね等を伸ばすため、少しずつ時刻を進める（最後の発言が伸びきったら止める）
  const lastAppeared = appearedAt.at(-1);
  const growing = !!battle && (shown < battle.turns.length || lastAppeared === undefined || now - lastAppeared < GROW_MS);
  useEffect(() => {
    if (!growing) return;
    const timer = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(timer);
  }, [growing]);

  // 通知の数。自分（プレイヤー1）の発言ごとに4つ（いいね・リポスト・観客の返信・審判の引用）、ほかの人が自分に言い返した発言ごとに1つ（自分への返信）
  const notifCount = (battle?.turns ?? [])
    .slice(0, shown)
    .reduce((sum, t) => sum + (t.speaker === 0 ? 4 : (t.target ?? 0) === 0 ? 1 : 0), 0); // 前の形のバトル（target なし）は1対1なので、相手 = 自分

  // スレッドを見ているときは、新しい発言が出るたびにいちばん下までスクロール
  useEffect(() => {
    if (view.name === "thread" && shown > 1) bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [view.name, shown]);

  // 掲示板（/thread）から「← タイムラインに戻る」で帰ってきたら、出ていく前の状態（どの画面・何レス目まで・いいね等・スクロール位置）に戻す。
  // ふつうは Next.js がこの画面を消さずに隠しておく（next.config.ts の cacheComponents）ので、戻ればそのままの状態で出る。
  // ただ、ほかの画面をいくつも見ると消されることがあるので、念のため出ていくときに sessionStorage にも置いておき、
  // この画面を新しく作り直したときだけ、それを読んで元に戻す（読んだら消す）
  const mountedOnce = useRef(false); // この画面を作ってから、すでに1回この処理をしたか（隠して戻ったときは true のまま）
  const battleKey = battle ? `${opening ?? ""}\n${battle.turns[0]?.text ?? ""}` : null; // どのレスバの状態か（別のレスバには使わない）
  useEffect(() => {
    if (!battleKey) return;
    const raw = sessionStorage.getItem(RETURN_KEY);
    if (raw) sessionStorage.removeItem(RETURN_KEY);
    if (mountedOnce.current) return; // 隠しておいた画面に戻ってきただけ。状態は残っているので、何もしない
    mountedOnce.current = true;
    if (!raw) {
      // 勝敗画面の「レスバを見返す」から来たとき（URL に ?review=1）は、最初からスレッドを開き、全部の発言を出しておく
      if (battle && new URLSearchParams(window.location.search).get("review") === "1") {
        const past = Date.now() - 10 * 60_000; // 十分前に出たことにする（いいね等も伸びきった数で出る）
        // eslint-disable-next-line react-hooks/set-state-in-effect -- 見返すときの状態や、保存した状態の復元は、マウントしてバトルが読めたあとにしか作れない
        setView({ name: "thread" });
        setThreadAt(past);
        announced.current = true; // 部屋にスレッドを開いた時刻を送り直さない
        setShown(battle.turns.length);
        setAppearedAt(battle.turns.map(() => past));
        setNow(Date.now());
      }
      return;
    }
    try {
      const s = JSON.parse(raw) as ReturnSnapshot;
      if (s.key !== battleKey) return;
      setView(s.view);
      setHomeTab(s.homeTab);
      setStartedAt(s.startedAt);
      setThreadAt(s.threadAt);
      if (s.threadAt !== null) announced.current = true; // スマホに送る時刻は、出ていく前に送ってある
      setShown(s.shown);
      setAppearedAt(s.appearedAt);
      setNow(Date.now());
      setSeenNotifs(s.seenNotifs);
      setLikedIds(s.likedIds);
      setRepostedIds(s.repostedIds);
      setFollowingIds(s.followingIds);
      setBookmarks(s.bookmarks ?? []);
      setReportedIds(s.reportedIds);
      requestAnimationFrame(() => window.scrollTo({ top: s.scrollY }));
    } catch {
      // 読めなければ、いつもどおり最初から見せる
    }
  }, [battleKey, battle]);
  /** 掲示板へ移る前に、いまの状態を置いておく（戻ったら上の処理で元に戻す） */
  const saveForReturn = () => {
    if (!battleKey) return;
    const s: ReturnSnapshot = {
      key: battleKey,
      view,
      homeTab,
      startedAt,
      threadAt,
      shown,
      appearedAt,
      seenNotifs,
      likedIds,
      repostedIds,
      followingIds,
      bookmarks,
      reportedIds,
      scrollY: window.scrollY,
    };
    sessionStorage.setItem(RETURN_KEY, JSON.stringify(s));
  };
  /** 掲示板（/thread）へ移る。threadId を渡すと、そのスレッドを開いた状態にする */
  const openBoard = (threadId?: string) => {
    saveForReturn();
    // from=timeline … 掲示板の上に「← タイムラインに戻る」を出す。t … 最初に開くスレッド
    // browse … 見るだけモードから来た印。掲示板でも、会場でレスバが始まったら結果画面へ戻す（components/RoomStartWatcher.tsx）
    router.push(`/thread?from=timeline${browse ? "&browse=1" : ""}${threadId ? `&t=${encodeURIComponent(threadId)}` : ""}`);
  };

  /** 「結果を見る」「投票する」ボタン。投票中ならスレッドの投票の欄へ、そうでなければ勝敗画面へ */
  const showResult = () => {
    if (!votingOpen) {
      router.push("/winner");
      return;
    }
    if (view.name !== "thread") go({ name: "thread" });
    // 画面が切り替わってから。欄がまだ出ていなければ（ノートが出る前）、スレッドのいちばん下へ
    setTimeout(() => (document.getElementById("vote") ?? bottomRef.current)?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  };

  /** 画面を切り替えて、いちばん上から見せる */
  const go = (next: View) => {
    // スレッドを初めて開いたら、そこからレスが増え始める（スマホは自分では決めず、PC が開いた時刻に合わせる）。
    // レスバがまだ届いていないときは、届いた時刻から数える（fetchBattle の中）
    const arrived = !!battle && battle.turns.length >= ROUNDS * 2;
    if ((next.name === "thread" || next.name === "post") && threadAt === null && arrived && !getWatchRoomCode()) {
      setThreadAt(clockNow());
    }
    // 通知画面を開いた・閉じたときは、そこまでの通知を「見た」ことにする（青い丸が消える）
    if (next.name === "notifications" || view.name === "notifications") setSeenNotifs(notifCount);
    setView(next);
    window.scrollTo({ top: 0 });
  };

  if (!avatars) return null;

  // ほかの人たちの今までのレスバ（いま見ている自分のレスバと同じものは出さない）
  const pastBattles = pastFetched.list.filter((b) => !isSameBattle(b, opening, avatars[0]?.name));

  // ===== ここからホーム（打つ前も、打った後も、同じ画面）。バトルが届くまでは、発言はまだ無い =====
  // 古い（レスが足りない）バトルは使わない
  const liveBattle = battle && battle.turns.length >= ROUNDS * 2 ? battle : null;
  const turns = (liveBattle?.turns ?? []).slice(0, shown); // いま見えている発言
  const finished = !liveBattle || shown >= liveBattle.turns.length;
  const nextSpeaker = liveBattle && !finished ? avatars[liveBattle.turns[shown].speaker] : null;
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
  // バズる発言（審判の点数がいちばん高い発言。components/likes.ts）
  const hits = hitTurns(battle?.turns ?? []);
  /** その発言の、伸びきったときのいいね・リポスト・表示回数 */
  const countsOf = (i: number) => turnCounts(turns[i], i, hits.has(i));
  // 投稿してからの伸び具合（0〜1）。ふつうの発言は最初が速く、だんだんゆっくり。バズる発言は途中から一気に（components/likes.ts）。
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
    return growthAt(step, hits.has(i));
  };
  /** その発言の、いま見えているいいね・リポスト・表示回数 */
  const countsNow = (i: number) => grown(countsOf(i), growth(i));
  // 返信は、投稿と同時には付かない。審判は少しあとに、観客はもっとあとに1人ずつ付く。
  // 観客の返信の数は、バズる発言なら SPECTATORS_PER_POST 人、ふつうの発言は 0〜2 人（発言ごとに決まる）
  const sinceAppeared = (i: number) => (appearedAt[i] === undefined ? Infinity : now - appearedAt[i]);
  const spectatorCountOf = (i: number) => (hits.has(i) ? SPECTATORS_PER_POST : (i * 7 + 2) % SPECTATORS_PER_POST);
  const spectatorDelayOf = (i: number, k: number) => 7000 + k * 9000 + ((i * 31 + k * 17) % 3000); // 投稿してから、k 人目の観客が返信するまで
  const judgeShown = (i: number) => sinceAppeared(i) >= JUDGE_REPLY_MS;
  /** いま付いている観客の返信（何人目か）の一覧 */
  const shownSpectators = (i: number) =>
    Array.from({ length: spectatorCountOf(i) }, (_, k) => k).filter((k) => sinceAppeared(i) >= spectatorDelayOf(i, k));
  /** 返信の投稿時間（投稿より delayMs あとに返信した） */
  const replyAgo = (i: number, delayMs: number) => {
    const sec = Math.max(0, Math.round(((last - i) * TURN_INTERVAL_MS - delayMs) / 1000));
    return sec === 0 ? "今" : `${sec}秒`;
  };
  const total = (t: Turn) => t.scores.logic + t.scores.counter + t.scores.fun;
  const who = (t: Turn) => ({
    name: avatars[t.speaker].name,
    handle: HANDLES[t.speaker],
    color: colorOf(t.speaker),
  });
  // 返信先 = 言い返した相手（前の形で保存されたバトルには target がないので、そのときは直前の人）
  const replyToOf = (i: number) => (i === 0 ? null : HANDLES[turns[i].target ?? turns[i - 1].speaker]);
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
      replies: (i < last ? 1 : 0) + (judgeShown(i) ? 1 : 0) + shownSpectators(i).length, // いま付いている返信：次の発言＋審判＋観客
      growth: growth(i),
      onProfile: () => openProfile(t.speaker),
      postId: `turn-${i}`,
      counts: countsOf(i),
    };
  };

  const openProfile = (target: Who) => go({ name: "profile", who: target });

  // 「〇〇さんが返信を入力中」
  // 返事を待っている間（打ったあと、AI の返事が届くまで）も、「入力中」を出す
  // スマホで、PC がまだ最初のつぶやきを打っていないときは「（プレイヤー1）さんが最初のポストを考えています」
  const waitingOpening = isWatcher && !opening;
  const typingName = nextSpeaker?.name ?? (opening && !liveBattle ? avatars[1]?.name : waitingOpening ? avatars[0]?.name : undefined);
  const typing = typingName && (
    <p className="flex items-center gap-2 border-b border-[#2f3336] px-4 py-3 text-[13px] text-[#71767b]">
      <span className="animate-pulse text-lg leading-none">•••</span>
      {waitingOpening
        ? `${typingName}さんが最初のポストを考えています`
        : turns.length === 0
          ? `${typingName}さんが返事を考えています`
          : `${typingName}さんが返信を入力中`}
    </p>
  );

  // タイムラインに出す「レスバ」：最初のつぶやきと「スレッドを表示」だけ（レスはスレッドを開くと見える）
  // ホームで、自分の1レス目の下に出す「スレッドを表示」（1レス目の投稿そのものは、上の自分の投稿が出している）
  const threadLink = (
    <button onClick={() => go({ name: "thread" })} className="flex w-full items-center gap-3 border-b border-[#2f3336] px-4 py-3 text-left active:bg-[#080808]">
      <span className="flex w-10 justify-center">
        <span className="h-6 w-6 rounded-full bg-[#333639]" />
      </span>
      <span className="text-[15px] text-[#1d9bf0]">スレッドを表示</span>
    </button>
  );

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
        counts={grown({ likes: Math.round(countsOf(i).likes / 2), reposts: Math.round(countsOf(i).reposts / 2), views: Math.round(countsOf(i).views * 0.6) }, growth(i))}
      />
    </div>
  );

  // 関係ない投稿・広告（アイコンを押すとその人のプロフィール）
  const fillerPost = (f: number) => (
    <FillerPost
      key={`filler-${f}`}
      post={FILLER_POSTS[f]}
      time={fillerTimeOf(f, FILLER_POSTS[f].likes)}
      postId={`filler-${f}`}
      onProfile={() => openProfile(FILLER_POSTS[f].handle)}
      onOpen={() =>
        openDetail({
          postId: `filler-${f}`,
          name: FILLER_POSTS[f].name,
          handle: FILLER_POSTS[f].handle,
          icon: FILLER_POSTS[f].icon,
          text: FILLER_POSTS[f].text,
          time: fillerTimeOf(f, FILLER_POSTS[f].likes),
          counts: fillerCounts(FILLER_POSTS[f].likes, `filler-${f}`),
        })
      }
    />
  );
  // 掲示板（3ちゃんねる）のまとめ投稿。本文はスレのタイトルと抜き出したレス、下に掲示板へのリンクカード。押すとそのスレッドを開く
  const matomePost = (k: number) => {
    const m = matome.items[k];
    if (!m) return null;
    return (
      <FillerPost
        key={`matome-${k}`}
        post={{ ...MATOME_ACCOUNT, text: matomeText(m), likes: 30 + m.count * 9 + (hashOf(m.id) % 200) }}
        time={agoLabel(m.createdAt, matome.at)}
        postId={`matome-${k}`}
        iconColor="bg-gradient-to-br from-orange-400 to-red-500 font-black text-white"
        onOpen={() => openBoard(m.id)}
        extra={
          <div className="mt-2 overflow-hidden rounded-2xl border border-[#2f3336]">
            <div className="flex items-center gap-3 bg-[#efefef] px-3 py-2.5 text-black">
              <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-orange-400 to-red-500 text-xs font-black text-white">3ch</span>
              <span className="min-w-0">
                <span className="block truncate text-[14px] font-bold text-green-900">{m.title}</span>
                <span className="block text-[12px] text-zinc-600">
                  3ちゃんねる・{m.board}板 · {m.count}レス
                </span>
              </span>
            </div>
            <p className="px-3 py-2 text-[13px] text-[#71767b]">続きを掲示板で読む</p>
          </div>
        }
      />
    );
  };
  // ハックツ中の人チャンネルの投稿（動画のカードつき）
  const hackzPost = (k: number) =>
    HACKZ_POSTS[k] ? (
      <FillerPost key={`hackz-${k}`} post={HACKZ_POSTS[k]} time={HACKZ_TIMES[k] ?? "11月"} postId={`hackz-${k}`} onProfile={() => openProfile(HACKZ.handle)} />
    ) : null;
  const adPost = (a: number) => <AdPostView key={`ad-${a}`} ad={AD_POSTS[a]} onProfile={() => openProfile(AD_POSTS[a].handle)} />;
  // ほかの人の今までのレスバ（k 番目）に出た人。@ID はレスバと名前から作る（Discord の ID などは使わない）
  const pastUser = (k: number, p: number) => {
    const b = pastBattles[k];
    const player = b.players[p] ?? { name: "名無し", type: "" };
    return { name: player.name, handle: `@past_${hashOf(`${p}-${b.id}`)}`, icon: player.name.slice(0, 1), iconImage: player.iconUrl };
  };
  // タイムラインに出す、ほかの人の今までのレスバ：1人目の最初のつぶやきと「スレッドを表示」（押すと全部の発言が読める）
  const pastBattlePost = (k: number) => {
    const b = pastBattles[k];
    if (!b) return null;
    const { iconImage, ...u } = pastUser(k, 0);
    const open = () => go({ name: "pastThread", index: k });
    return (
      <div key={`pb-${b.id}`} onClick={open} className="cursor-pointer border-b border-[#2f3336] active:bg-[#080808] [&>article]:border-b-0">
        <FillerPost post={{ ...u, text: b.opening, likes: 10 + (hashOf(b.id) % 500) }} time={agoLabel(b.createdAt, pastFetched.at)} iconImage={iconImage} />
        <p className="flex items-center gap-3 px-4 pb-3">
          <span className="flex w-10 justify-center">
            <span className="h-6 w-6 rounded-full bg-[#333639]" />
          </span>
          <span className="text-[15px] text-[#1d9bf0]">スレッドを表示</span>
        </p>
      </div>
    );
  };
  // ほかの人の今までのレスバの、全部の発言（言い返した相手への返信として出す）
  const pastThread = (k: number) => {
    const b = pastBattles[k];
    if (!b) return null;
    const time = agoLabel(b.createdAt, pastFetched.at);
    return b.turns.map((t, i) => {
      const { iconImage, ...u } = pastUser(k, t.speaker);
      return (
        <SimplePost
          key={`pt-${b.id}-${i}`}
          {...u}
          iconImage={iconImage}
          time={time}
          replyTo={i === 0 ? undefined : pastUser(k, t.target).handle}
          text={t.text}
          likes={5 + (hashOf(`${i}-${b.id}`) % 300)}
        />
      );
    });
  };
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
        time={replyAgo(index, JUDGE_REPLY_MS)}
        replyTo={who(t).handle}
        text={`${t.comment}（論理${t.scores.logic}・反論${t.scores.counter}・面白さ${t.scores.fun} → 💥${t.damage}ダメージ）`}
        likes={Math.round(countsNow(index).likes * 0.4)}
        postId={`jr-${index}`}
        onProfile={() => openProfile("@judge")}
      />
    );
  };
  const spectatorOf = (index: number, k: number) => SPECTATOR_REPLIES[(index * SPECTATORS_PER_POST + k) % SPECTATOR_REPLIES.length];
  const spectatorPost = (index: number, k: number) => {
    const s = spectatorOf(index, k);
    const likes = Math.round((((index + 1) * (k + 3) * 17) % 25) * growth(index)); // 観客の返信は、いいね 0〜24 件
    return (
      <SimplePost
        key={`spec-${index}-${k}`}
        {...s}
        time={replyAgo(index, spectatorDelayOf(index, k))}
        replyTo={who(turns[index]).handle}
        likes={likes}
        postId={`spec-${index}-${k}`}
        onProfile={() => openProfile(s.handle)}
        onOpen={() => openDetail({ postId: `spec-${index}-${k}`, name: s.name, handle: s.handle, icon: s.icon, text: s.text, time: ago(index), counts: simpleCounts(likes, `spec-${index}-${k}`) })}
      />
    );
  };
  // プロフィールに出す「今までの投稿」（h = PAST_HANDLES の番号、k = 何番目の投稿か）
  const pastPost = (h: number, k: number) => {
    const handle = PAST_HANDLES[h];
    const text = handle ? pastTextsOf(handle)[k] : undefined;
    if (!handle || !text) return null;
    const player = playerOfHandle(handle); // レスバに出た人なら、その番号
    const p = player !== null && avatars[player] ? player : -1; // レスバに出た人なら 0〜3、ほかの人は -1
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
        iconColor={p >= 0 ? `${PLAYER_BG[colorOf(p as PlayerIndex)]} text-[17px] font-bold text-white` : undefined}
        onOpen={() =>
          openDetail({
            postId: id,
            name: u.name,
            handle,
            icon: u.icon,
            text,
            time: pastTimeOf(handle, k, startedAt ?? new Date(2026, 11, 19).getTime()),
            counts: fillerCounts(20 + ((hashOf(id) * 3) % 3000), id),
          })
        }
      />
    );
  };
  // トレンドのワードの検索結果に出す投稿（q = SEARCH_WORDS の番号、k = 何番目か。k が小さいほど新しい）
  const searchAuthor = (q: number, k: number) => OTHER_USERS[(hashOf(SEARCH_WORDS[q] ?? "") + k * 7) % OTHER_USERS.length];
  const searchLikes = (q: number, k: number) => 5 + ((hashOf(`${q}:${k}`) * 7) % 2400);
  const searchPost = (q: number, k: number) => {
    const word = SEARCH_WORDS[q];
    if (!word) return null;
    const h = hashOf(word);
    const text = word.startsWith("#")
      ? `${SEARCH_LINES_TAG[(h + k * 5) % SEARCH_LINES_TAG.length]} ${word}`
      : `「${word}」${SEARCH_LINES_WORD[(h + k * 5) % SEARCH_LINES_WORD.length]}`;
    const u = searchAuthor(q, k);
    const id = `srch-${q}-${k}`;
    return (
      <FillerPost
        key={id}
        post={{ ...u, text, likes: searchLikes(q, k) }}
        time={k === 0 ? "1分" : k < 6 ? `${k * 7}分` : `${k - 4}時間`}
        postId={id}
        onProfile={() => openProfile(u.handle)}
        onOpen={() => openDetail({ postId: id, name: u.name, handle: u.handle, icon: u.icon, text, time: k === 0 ? "1分" : k < 6 ? `${k * 7}分` : `${k - 4}時間`, counts: fillerCounts(searchLikes(q, k), id), topic: word })}
      />
    );
  };
  const turnPost = (i: number) => <ReplyPost key={`turn-${i}`} {...postProps(i)} thread={false} onClick={() => go({ name: "post", index: i })} />;
  /** 投稿のID（例："turn-3"）から、その投稿を作る（プロフィールのリポスト・いいね欄で使う） */
  const renderById = (id: string) => {
    const [kind, a, b] = id.split("-");
    const n = Number(a);
    if (kind === "filler") return fillerPost(n);
    if (kind === "hackz") return hackzPost(n);
    if (kind === "matome") return matomePost(n);
    if (kind === "srch") return searchPost(n, Number(b));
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
        {/* 最初のつぶやき：打つ前は入力欄、打った後は自分の投稿（バトルが届いたら、下の「レス」に変わる） */}
        {browse ? (
          // 見るだけモード：ポストする欄の代わりに、案内を出す
          <div className="flex items-center gap-3 border-b border-[#2f3336] px-4 py-3">
            <span className="text-2xl">👀</span>
            <div className="min-w-0 flex-1">
              <p className="text-[15px] font-bold text-[#e7e9ea]">見るだけモード</p>
              <p className="text-[13px] leading-snug text-[#71767b]">みんなの今までのレスバが流れています。ポストはできません。</p>
            </div>
            {canGoBack && (
              <button onClick={() => router.back()} className="shrink-0 rounded-full border border-[#536471] px-4 py-1.5 text-[14px] font-bold text-[#e7e9ea] active:opacity-70">
                ← もどる
              </button>
            )}
          </div>
        ) : !opening && isWatcher ? null : !opening ? (
          // スマホ（PC のレスバを見ている側）は打たない（PC が打ったつぶやきが届くのを待つ）
          <OpeningComposer
            name={avatars[0].name}
            onSubmit={(text) => {
              requested.current = false; // 新しいつぶやきで、バトルを作り直す
              setShown(0);
              setBattle(null);
              setOpening(text);
              // ポストしたら、そのままスレッドを開く。レスを増やし始めるのは、新しいレスバが届いてから（fetchBattle の中）
              setThreadAt(null);
              setView({ name: "thread" });
              window.scrollTo({ top: 0 });
            }}
          />
        ) : (
          // 自分の1レス目は、バトルが始まっても同じ場所に残す（タイムラインの中身を変えない）
          <FillerPost
            post={{ name: avatars[0].name, handle: "@player1", icon: avatars[0].name.slice(0, 1), text: opening, likes: 0 }}
            time="いま"
            postId="my-opening"
            iconColor="bg-[#f4212e]"
          />
        )}
        {turns.length > 0 && threadLink}
        {error && (
          <div className="flex flex-col items-center gap-3 border-b border-[#2f3336] px-4 py-4 text-sm">
            <p className="text-center text-[#f4212e]">{error}</p>
            <button type="button" onClick={fetchBattle} className="rounded-full border border-[#536471] px-4 py-1.5 font-bold text-[#e7e9ea] active:opacity-70">
              もう一度
            </button>
          </div>
        )}
        {/* 見るだけモードでは、いちばん上に今までのレスバを1つ出す（開いてすぐ、レスバが目に入るように） */}
        {browse && pastBattlePost(0)}
        {fillerPost(0)}
        {turns.length === 0 && typing}
        {hackzPost(0)}
        {adPost(0)}
        {last >= 0 && judgePost(last)}
        {!browse && pastBattlePost(0)}
        {matomePost(0)}
        {fillerPost(1)}
        {hackzPost(1)}
        {pastBattlePost(1)}
        {fillerPost(2)}
        {fillerPost(3)}
        {adPost(1)}
        {pastBattlePost(2)}
        {hackzPost(2)}
        {fillerPost(4)}
        {pastBattlePost(3)}
        {fillerPost(5)}
        {matomePost(1)}
        {adPost(2)}
        {pastBattlePost(4)}
        {fillerPost(6)}
        {fillerPost(7)}
        {pastBattlePost(5)}
        {fillerPost(8)}
        {adPost(3)}
        {pastBattlePost(6)}
        {fillerPost(9)}
        {fillerPost(10)}
        {pastBattlePost(7)}
        {fillerPost(11)}
        {matomePost(2)}
        {adPost(4)}
        {pastBattlePost(8)}
        {fillerPost(12)}
        {fillerPost(13)}
        {pastBattlePost(9)}
        {/* 見るだけモードでは多めにもらっているので、残りもここに並べる（ふだんは10個までしか無いので、何も出ない） */}
        {pastBattles.slice(10).map((_, k) => pastBattlePost(k + 10))}
        {adPost(5)}
        {fillerPost(14)}
        {fillerPost(15)}
        {fillerPost(16)}
        {fillerPost(17)}
        {fillerPost(18)}
        {fillerPost(19)}
        {fillerPost(20)}
        {fillerPost(21)}
        {fillerPost(22)}
        {fillerPost(23)}
        {adPost(6)}
      </>
    ) : (
      // フォロー中：レスバに出た人と審判の投稿だけ
      <>
        {battlePreview}
        {turns.length === 0 && typing}
        {turns.map((_, i) => judgePost(i)).reverse()}
      </>
    );

  // ===== 2. スレッド（レスバの全部の発言） =====
  const thread = (
    <>
      {/* レスバが届くまでは、自分の最初のつぶやきだけを出す（下に「返事を考えています」） */}
      {turns.length === 0 && opening && (
        <FillerPost
          post={{ name: avatars[0].name, handle: "@player1", icon: avatars[0].name.slice(0, 1), text: opening, likes: 0 }}
          time="いま"
          postId="my-opening"
          iconColor="bg-[#f4212e]"
        />
      )}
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
          counts={countsOf(0)}
        />
      )}
      {turns.slice(1).map((_, k) => {
        const i = k + 1;
        return <ReplyPost key={i} {...postProps(i)} thread={i < last || !finished} onClick={() => go({ name: "post", index: i })} />;
      })}
      {typing}
      {/* レスバが終わったら、最後の発言の後にコミュニティーノート風の補足を出す */}
      {finished && liveBattle && <CommunityNote battle={liveBattle} />}
      {/* 部屋のレスバ：投票の欄（読み返しながら投票できるように、スレッドのいちばん下に出す） */}
      {voting && liveBattle && voteRoom && (
        <section id="vote" className="flex scroll-mt-16 flex-col gap-4 border-t border-[#2f3336] px-4 py-6">
          <VotePanel
            battle={liveBattle}
            view={vote.view}
            roomCode={voteRoom}
            isWatcher={isWatcher}
            myAvatar={myAvatar}
            onChange={refreshVote}
            qrClassName="lg:hidden"
          />
        </section>
      )}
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
          counts={countsOf(index)}
        />

        {/* 返信：次の発言（スレッドの続き） → 審判 → 観客 */}
        {index < last && <ReplyPost {...postProps(index + 1)} thread={false} onClick={() => go({ name: "post", index: index + 1 })} />}
        {index === last && typing}
        {judgeShown(index) && judgeReply(index)}
        {shownSpectators(index).map((k) => spectatorPost(index, k))}
      </>
    );
  };

  // 観客・一般の人の投稿の詳細（投稿と、その返信。返信も押せて、さらに詳細が開く）
  const openDetail = (post: PostMeta) => go({ name: "detail", post, from: view });
  const detailPage = (p: PostMeta) => (
    <>
      <article className="border-b border-[#2f3336] px-4 pt-3 pb-3">
        <div className="flex items-center gap-3">
          <UserIcon handle={p.handle} icon={p.icon} textClass="text-[17px]" onClick={() => openProfile(p.handle)} />
          <div className="min-w-0 flex-1 leading-5">
            <p className="truncate text-[15px] font-bold text-[#e7e9ea]">{p.name}</p>
            <p className="truncate text-[15px] text-[#71767b]">{p.handle}</p>
          </div>
          <PostMenuButton meta={p} />
        </div>
        <p className="mt-3 whitespace-pre-wrap text-[17px] leading-6 text-[#e7e9ea]">{p.text}</p>
        <p className="mt-4 text-[15px] text-[#71767b]">{p.time}</p>
        <div className="mt-3 border-t border-[#2f3336] pb-1">
          <PostActions {...p.counts} postId={p.postId} />
        </div>
      </article>
      {/* 返信（この投稿の内容に合わせたもの。押すとその返信の詳細へ） */}
      {repliesOfPost(p).map((r, k) => {
        const id = `${p.postId}-r${k}`;
        const likes = 25 + k * 40;
        const meta: PostMeta = { postId: id, name: r.name, handle: r.handle, icon: r.icon, text: r.text, time: "いま", counts: simpleCounts(likes, id), topic: p.topic };
        return (
          <SimplePost
            key={id}
            name={r.name}
            handle={r.handle}
            icon={r.icon}
            text={r.text}
            time="いま"
            replyTo={p.handle}
            likes={likes}
            postId={id}
            onProfile={() => openProfile(r.handle)}
            onOpen={() => openDetail(meta)}
          />
        );
      })}
    </>
  );
  // 投稿を引用したポスト（押すとその引用の詳細へ）
  const quotesPage = (p: PostMeta) => (
    <>
      <p className="border-b border-[#2f3336] px-4 py-3 text-[15px] text-[#71767b]">{p.name}さんのポストを引用しています</p>
      {quotesOfPost(p).map((q, k) => {
        const id = `${p.postId}-q${k}`;
        const likes = 15 + k * 9;
        return (
          <div key={id} className="border-b border-[#2f3336]">
            <SimplePost
              name={q.name}
              handle={q.handle}
              icon={q.icon}
              text={q.text}
              time="いま"
              likes={likes}
              postId={id}
              onProfile={() => openProfile(q.handle)}
              onOpen={() => openDetail({ postId: id, name: q.name, handle: q.handle, icon: q.icon, text: q.text, time: "いま", counts: simpleCounts(likes, id), topic: p.topic })}
            />
            <div className="mx-4 mb-3 rounded-xl border border-[#2f3336] px-3 py-2 text-[14px] leading-5">
              <p className="font-bold text-[#e7e9ea]">{p.name} <span className="font-normal text-[#71767b]">{p.handle}</span></p>
              <p className="whitespace-pre-wrap text-[#e7e9ea]">{p.text}</p>
            </div>
          </div>
        );
      })}
    </>
  );

  const likesOf = (i: number) => countsNow(i).likes; // その発言のいま見えているいいね数
  // ===== 通知（自分 = プレイヤー1 への反応。新しい順） =====
  // 自分のポスト → いいね・リポスト・観客の返信・審判の引用、ほかの人が自分に言い返した発言 → 自分への返信（メンション）
  const actorOf = (u: { name: string; handle: string; icon: string }): NotificationActor => ({ name: u.name, handle: u.handle, icon: u.icon, onClick: () => openProfile(u.handle) });
  const notifications: BattleNotification[] = [
    ...turns
      .map((t, i): BattleNotification[] => {
        if (t.speaker !== 0) return (t.target ?? 0) === 0 ? [{ kind: "post", node: turnPost(i), mention: true }] : [];
        const openPost = () => go({ name: "post", index: i });
        const spectators = Array.from({ length: SPECTATORS_PER_POST }, (_, k) => spectatorOf(i, k));
        const likes = likesOf(i);
        const reposts = countsNow(i).reposts;
        // いいねした人のアイコン：その投稿の観客 → タイムラインの人の順に、いいねの数だけ（最大8人）
        const likers = [...spectators, ...FILLER_POSTS].slice(0, Math.min(likes, 8)).map(actorOf);
        const reposters = spectators.slice(0, Math.min(reposts, SPECTATORS_PER_POST)).map(actorOf);
        return [
          ...(likes > 0 ? [{ kind: "like" as const, actors: likers, others: likes - likers.length, quote: t.text, onClick: openPost }] : []),
          ...(reposts > 0 ? [{ kind: "repost" as const, actors: reposters, others: reposts - reposters.length, quote: t.text, onClick: openPost }] : []),
          { kind: "post", node: spectatorPost(i, 0), mention: true },
          { kind: "post", node: judgePost(i), verified: true },
        ];
      })
      .reverse()
      .flat(),
    // レスバの前からあった通知（フォローなど）
    { kind: "follow", actors: [FILLER_POSTS[0], SPECTATOR_REPLIES[7], FILLER_POSTS[3]].map(actorOf), others: 9 },
    { kind: "like", actors: [FILLER_POSTS[2], FILLER_POSTS[6]].map(actorOf), others: 31, quote: PLAYER_PAST_POSTS[0] },
    { kind: "follow", actors: [{ name: "審判", handle: "@judge", icon: "👨‍⚖️" }].map(actorOf), others: 0, verified: true },
  ];
  const players = avatars.map((a, p) => ({ name: a.name, handle: HANDLES[p], color: PLAYER_BG[colorOf(p as PlayerIndex)] }));
  // ===== プロフィール（全員分） =====
  const isPlayer = (target: Who): target is PlayerIndex => typeof target === "number";
  const profileUser = (target: Who): ProfileUser => {
    if (isPlayer(target)) {
      const a = avatars[target];
      // 自分（0）は、編集した自己紹介があればそれを使う（名前は変えられない）
      return {
        name: a.name,
        handle: HANDLES[target],
        icon: a.name.slice(0, 1),
        color: PLAYER_BG[colorOf(target)],
        banner: PLAYER_BANNER[colorOf(target)],
        // 見るだけモードのゲスト（診断していない人）には、分身の情報が無いので出さない
        bio: (target === 0 ? myBio : null) ?? (isGuest ? "見るだけのゲストです。" : `${a.type}のAI分身。${a.tone}`),
        isMe: target === 0,
        tags: isGuest
          ? []
          : [`${a.profile.type}（${a.profile.archetype}）`, `攻撃性：${a.profile.aggression}`, `メンタル：${a.profile.resilience}`, ...a.profile.fightingStyle, ...a.profile.weaknesses.map((w) => `弱点：${w}`)],
        stats: isGuest
          ? []
          : [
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
      iconUrl: u.iconUrl,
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
      shownSpectators(i).map((k) => (spectatorOf(i, k).handle === target ? spectatorPost(i, k) : null)),
    );
    const hackz = target === HACKZ.handle ? HACKZ_POSTS.map((_, k) => hackzPost(k)) : [];
    return [...replies.reverse(), ...hackz, f >= 0 ? fillerPost(f) : null, a >= 0 ? adPost(a) : null, ...past];
  };
  // ===== 検索結果（トレンドのワードを押したとき） =====
  const openSearch = (t: Trend) => go({ name: "search", query: t.name });
  const searchUserOf = (u: { name: string; handle: string; icon: string; iconUrl?: string }): SearchUser => ({ ...u, bio: USER_BIOS[u.handle], onClick: () => openProfile(u.handle) });
  const searchView = (query: string) => {
    if (query === "#レスバ") {
      // #レスバ は、いまのレスバの発言と審判の投稿
      const byLikes = turns.map((_, i) => ({ i, likes: countsNow(i).likes })).sort((a, b) => b.likes - a.likes);
      return {
        top: byLikes.map(({ i }) => turnPost(i)),
        latest: turns.flatMap((_, i) => [turnPost(i), judgePost(i)]).reverse(),
        users: [
          ...avatars.map((a, i) => {
            const p = i as PlayerIndex;
            return {
              name: a.name,
              handle: HANDLES[p],
              icon: a.name.slice(0, 1),
              color: PLAYER_BG[colorOf(p)],
              bio: `${a.type}のAI分身`,
              onClick: () => openProfile(p),
            };
          }),
          searchUserOf({ name: "審判", handle: "@judge", icon: "👨‍⚖️" }),
        ],
      };
    }
    const q = SEARCH_WORDS.indexOf(query);
    if (q < 0) return { top: [], latest: [], users: [] };
    const ks = Array.from({ length: SEARCH_POSTS_PER_WORD }, (_, k) => k);
    const authors = [...new Map(ks.map((k) => searchAuthor(q, k)).map((u) => [u.handle, u])).values()];
    return {
      top: [...ks].sort((a, b) => searchLikes(q, b) - searchLikes(q, a)).map((k) => searchPost(q, k)),
      latest: ks.map((k) => searchPost(q, k)),
      users: authors.map(searchUserOf),
    };
  };

  // 見出しの「〇件のポスト」。レスバに出た人は表示している数、ほかの人は昔から使っている設定なので 1,000〜100,000 件くらい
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
    following: (handle) => followingIds.includes(handle),
    toggleFollow: (handle) => setFollowingIds((ids) => toggleIn(ids, handle)),
  };

  const lang = settings.lang;
  const titleJa = TAB_TITLES[view.name];
  const title = titleJa ? tl(lang, titleJa) : undefined;
  const unread = view.name === "notifications" ? 0 : notifCount - seenNotifs; // まだ見ていない通知の数
  const openNav = (n: (typeof NAV)[number]["view"]) => {
    if (n === "board") {
      openBoard();
      return;
    }
    go(n === "profile" ? { name: "profile", who: 0 } : { name: n });
  };
  // パソコンの右の列に出すトレンド（1位は #レスバ）とおすすめユーザー
  // 2位には、掲示板でいちばん伸びているスレッドを入れる（押すと掲示板でそのスレッドを開く）
  const topMatome = matome.items[0];
  const boardTrend = topMatome ? [{ category: `3ちゃんねる・${topMatome.board}板`, name: topMatome.title, posts: `${topMatome.count}レス` }] : [];
  const sideTrends = [
    { category: tl(lang, "いま話題・トレンド"), name: "#レスバ", posts: postCountLabel(lang, turns.length * 1234 + 8000) },
    ...boardTrend,
    ...FOR_YOU_TRENDS,
  ].slice(0, 3);
  const onSideTrend = (t: Trend) => (topMatome && t.name === topMatome.title ? openBoard(topMatome.id) : openSearch(t));
  // おすすめユーザー：自分（プレイヤー1）以外のレスバの相手 → 審判 → ハックツ
  const sideUsers = [
    ...avatars.slice(1).map((a, i) => {
      const p = (i + 1) as PlayerIndex;
      return { name: a.name, handle: HANDLES[p], icon: a.name.slice(0, 1), color: PLAYER_BG[colorOf(p)], onClick: () => openProfile(p) };
    }),
    { name: "審判", handle: "@judge", icon: "👨‍⚖️", onClick: () => openProfile("@judge") },
    { ...HACKZ, onClick: () => openProfile(HACKZ.handle) },
  ];

  return (
    <InteractionsContext.Provider value={interactions}>
    <PostMenuContext.Provider value={openMenu}>
      {/* スマホ：真ん中の列だけ（下にナビゲーション）。パソコン（md 以上）：左にナビ、真ん中にタイムライン、右（lg 以上）にトレンド */}
      <div className="theme-auto min-h-dvh bg-black text-[#e7e9ea] md:flex md:justify-center" data-theme={settings.theme} style={{ fontFamily: SNS_FONT }}>
        <ThemeStyle />
        {/* 見るだけモードで待っているスマホは、会場でレスバが始まったら結果画面へ戻す（画面には何も出さない） */}
        {browse && <RoomStartWatcher />}
        <LeftSidebar
          className="hidden md:flex"
          items={NAV.map((n) => ({
            key: n.view,
            label: tl(lang, n.label),
            icon: n.icon,
            active: NAV_OF[view.name] === n.view,
            badge: n.view === "notifications" ? unread : undefined,
            onClick: () => openNav(n.view),
          }))}
          me={{ name: avatars[0].name, handle: HANDLES[0], color: PLAYER_BG[colorOf(0)] }}
          onMe={() => openProfile(0)}
          finished={!!liveBattle && finished}
          onResult={showResult}
          resultLabel={votingOpen ? "投票へ" : "結果を見る"}
          canPost={!browse}
        />
        <Screen bare className="md:mx-0 md:max-w-[600px] md:border-x md:border-[#2f3336]">
          <div {...pullToRefresh.handlers}>
          {/* 上に固定する見出し */}
          <header className="sticky top-0 z-10 border-b border-[#2f3336] bg-black/65 backdrop-blur-md">
            {view.name === "home" ? (
              <>
                {/* アイコン・「ホーム」の段はスマホだけ（パソコンはタブだけ） */}
                <div className="grid h-[53px] grid-cols-[40px_1fr_40px] items-center px-4 md:hidden">
                  <button onClick={() => go({ name: "profile", who: 0 })} aria-label="プロフィール">
                    <UserIcon handle={HANDLES[0]} icon={avatars[0].name.slice(0, 1)} color={PLAYER_BG[colorOf(0)]} size={32} textClass="text-[13px]" />
                  </button>
                  <p className="text-center text-[17px] font-bold">ホーム</p>
                  <span className="text-right text-xl">⚙</span>
                </div>
                <nav className="grid grid-cols-2 text-[15px]">
                  {HOME_TABS.map((t) => (
                    <button key={t.key} onClick={() => setHomeTab(t.key)} className="flex justify-center py-4 active:bg-[#181818]">
                      <span className={`relative ${homeTab === t.key ? "font-bold text-[#e7e9ea]" : "text-[#71767b]"}`}>
                        {tl(lang, t.label)}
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
                  onClick={() =>
                    go(
                      view.name === "post"
                        ? { name: "thread" }
                        : view.name === "quotes"
                          ? { name: "detail", post: view.post }
                          : view.name === "detail"
                            ? (view.from ?? { name: "home" })
                          : view.name === "dm"
                            ? { name: "messages" }
                            : view.name === "search"
                              ? { name: "explore" }
                              : view.name === "settings"
                                ? { name: "profile", who: 0 }
                                : { name: "home" },
                    )
                  }
                  className="text-xl"
                  aria-label="戻る"
                >
                  ←
                </button>
                {view.name === "search" ? (
                  // 検索ボックス（押したワードが入っている）
                  <div className="flex flex-1 items-center gap-2 rounded-full border border-[#1d9bf0] px-4 py-2 text-[15px]">
                    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-[#1d9bf0]" fill="none" stroke="currentColor" strokeWidth={2}>
                      <path d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4" />
                    </svg>
                    <span className="truncate">{view.query}</span>
                  </div>
                ) : view.name === "profile" ? (
                  <div className="leading-5">
                    <p className="text-[20px] font-bold">{profileUser(view.who).name}</p>
                    <p className="text-[13px] text-[#71767b]">{postCountLabel(lang, postCount(view.who))}</p>
                  </div>
                ) : (
                  <p className="text-[20px] font-bold">{view.name === "dm" ? "メッセージ" : view.name === "quotes" ? "引用" : view.name === "settings" ? tl(lang, "設定") : "ポスト"}</p>
                )}
              </div>
            )}
            {view.name !== "explore" && <PullIndicator pull={pullToRefresh.pull} refreshing={pullToRefresh.refreshing} />}
          </header>

          <section className="flex flex-1 flex-col">
            {view.name === "home" && home}
            {view.name === "thread" && thread}
            {view.name === "post" && postDetail(view.index)}
            {view.name === "pastThread" && pastThread(view.index)}
            {view.name === "detail" && detailPage(view.post)}
            {view.name === "quotes" && quotesPage(view.post)}
            {view.name === "explore" && (
              <ExplorePanel
                players={players}
                battlePosts={turns.length}
                onTrend={openSearch}
                onProfile={openProfile}
                pullIndicator={<PullIndicator pull={pullToRefresh.pull} refreshing={pullToRefresh.refreshing} />}
              />
            )}
            {view.name === "search" && <SearchPanel key={view.query} {...searchView(view.query)} />}
            {view.name === "notifications" && <NotificationsPanel items={notifications} />}
            {view.name === "messages" && <MessagesPanel onOpen={(index) => go({ name: "dm", index })} />}
            {view.name === "settings" && <SettingsPanel lang={lang} theme={settings.theme} />}
            {view.name === "bookmarks" &&
              (bookmarks.length === 0 ? (
                <p className="px-4 py-10 text-center text-sm text-[#71767b]">まだブックマークはありません。ポストの「⋯」から、ブックマークできます。</p>
              ) : (
                bookmarks.map((p) => (
                  <SimplePost key={p.postId} name={p.name} handle={p.handle} icon={p.icon} text={p.text} time={p.time} likes={p.counts.likes} onOpen={() => openDetail(p)} />
                ))
              ))}
            {view.name === "dm" && <DmPanel index={view.index} />}
            {view.name === "profile" && (
              <ProfilePanel
                key={String(view.who)}
                user={profileUser(view.who)}
                posts={profilePosts(view.who)}
                reposts={profileReposts(view.who)}
                likes={profileLikes(view.who)}
                onSaveProfile={view.who === 0 ? setMyBio : undefined}
              />
            )}
          </section>

          {/* 下のナビゲーションに隠れないための余白 */}
          <div className="h-32 shrink-0 md:h-16" />

          {/* 右下の丸いボタン（終わったら「結果を見る」）。スマホだけ（パソコンは左の列の青いボタン） */}
          <div className="pointer-events-none fixed inset-x-0 bottom-[68px] z-20 mx-auto flex w-full max-w-md justify-end px-4 md:hidden">
            {liveBattle && finished ? (
              <button
                onClick={showResult}
                className="pointer-events-auto rounded-full bg-[#1d9bf0] px-6 py-3.5 text-[15px] font-bold text-white shadow-lg shadow-black/50 active:bg-[#1a8cd8]"
              >
                {tl(lang, votingOpen ? "投票する" : "結果を見る")}
              </button>
            ) : browse ? null : ( // 見るだけモードでは、ポストの「+」を出さない
              <span className="flex h-14 w-14 items-center justify-center rounded-full bg-[#1d9bf0] text-3xl font-light text-white shadow-lg shadow-black/50">
                +
              </span>
            )}
          </div>

          {/* 下に固定するナビゲーション（ホーム・見つける・通知・メッセージ・ブックマーク・プロフィール・設定・掲示板）。スマホだけ（パソコンは左の列） */}
          <nav className="fixed inset-x-0 bottom-0 z-20 mx-auto grid h-[53px] w-full max-w-md grid-cols-8 border-t border-[#2f3336] bg-black/85 backdrop-blur-md md:hidden">
            {NAV.map((n) => {
              const active = NAV_OF[view.name] === n.view;
              return (
                <button
                  key={n.view}
                  onClick={() => openNav(n.view)}
                  className={`relative flex items-center justify-center ${active ? "text-[#e7e9ea]" : "text-[#71767b]"}`}
                  aria-label={tl(lang, n.label)}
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
          </div>
        </Screen>
        <RightSidebar
          className="hidden lg:flex"
          trends={sideTrends}
          onTrend={onSideTrend}
          onMoreTrends={() => go({ name: "explore" })}
          users={sideUsers}
          onMoreUsers={() => go({ name: "explore" })}
          watchUrl={watchUrl}
        />
      </div>
    {menuMeta && (
      <PostMenuSheet
        bookmarked={bookmarks.some((b) => b.postId === menuMeta.postId)}
        reported={reportedIds.includes(menuMeta.postId)}
        onBookmark={() => {
          const post = menuMeta;
          setBookmarks((list) => (list.some((b) => b.postId === post.postId) ? list.filter((b) => b.postId !== post.postId) : [post, ...list]));
          setMenuMeta(null);
        }}
        onReport={() => setReportedIds((ids) => (ids.includes(menuMeta.postId) ? ids : [menuMeta.postId, ...ids]))}
        onQuotes={() => {
          const post = menuMeta;
          setMenuMeta(null);
          go({ name: "quotes", post });
        }}
        onClose={() => setMenuMeta(null)}
      />
    )}
    </PostMenuContext.Provider>
    </InteractionsContext.Provider>
  );
}
