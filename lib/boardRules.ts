// このファイルは何をするか：
// 「AIの掲示板」（/thread）を、見ている全員で同じものにするための決まりごと（時間の計算）を置く。
//   ・スレッドはデータベースに1回だけ保存する。レスは最初に全部作っておき、
//     「スレッドが立った時刻」から計算した時刻になったら1件ずつ見えるようにする
//     → 同じ時刻に開いた人には、同じレスが同じ数だけ見える（レスを1件ずつ保存しなくてよい）
//   ・新しいスレッドを立てるのはサーバーだけ。前のスレッドが立ってから NEW_THREAD_INTERVAL たっていたら立てる
//   ・スレッドごとに「人気度」（過疎・ふつう・人気・祭り）があり、それでレスの数と書き込みの速さが変わる
//     人気のスレッドは、最初に作ったレスを出し切りそうになったら、続きを AI に作ってもらって足していく
//   ・今まで遊んだ人の分身（常連。lib/regularRules.ts）が多く来ているスレッドほど、盛り上がりやすい
//   ・止まった古いスレッドも、ときどきだれかが書き込んで、一覧の上に戻ってくる（掘り起こし。pickRevival）
//   ・一覧（現行スレ）は、最後に書き込まれた順の上位 BOARD_LIMIT 個。そこから外れたスレッドは「過去ログ」として、ページに分けて読める
//   ・一覧の並べ方（更新順・新スレ順・勢い順・レス数順）と「勢い」（1日あたりのレスの数）も、ここで計算する
// 画面（app/thread/page.tsx）と API（app/api/thread/route.ts）の両方から使う。
// データベースや画面に頼らないので、単体テスト（tests/boardRules.test.ts）もできる。

import type { ThreadData } from "@/data/thread";

/** 全員で共有するスレッド。createdAt はスレッドが立った時刻（ミリ秒） */
export type SharedThread = ThreadData & { createdAt: number };

/**
 * 掲示板全体の数（板ごとのスレ数などに使う）。
 * regulars は、常連として掲示板に来ることのある分身の数（今まで遊んだ人の数）
 */
export type BoardStats = { threads: number; posts: number; byBoard: Record<string, number>; regulars?: number };

/** 過去ログ（GET /api/thread?archive=ページ）が返すもの。total は過去ログ全体の数、pages は全部で何ページか */
export type ArchiveResponse = { now: number; threads: SharedThread[]; total: number; page: number; pages: number };

/**
 * API（GET /api/thread）が返すもの。now はサーバーの時刻（画面の時計がずれていても、そろえられるように）。
 * mine は、見ている人がログインしていれば、その人の分身の ID（「（あなた）」の印を付けるため）
 */
export type BoardResponse = { now: number; threads: SharedThread[]; stats: BoardStats; mine?: string | null };

/**
 * 板（スレッドのジャンル）。スレッドごとに1つ。
 *   weight … この板になりやすさ（合計 100）
 *   about  … AI に伝える、この板の説明
 *   nanashi … この板の通りすがりの名前（5ちゃんねるの「板ごとの名無しの名前」のようなもの。名前はオリジナル）
 */
export const BOARDS = {
  chat: {
    label: "雑談",
    weight: 24,
    about: "なんでもありの雑談。日常のできごと、どうでもいい話、ふと思ったこと。なんJのようなノリ",
    nanashi: "風呂上がりの名無し",
  },
  personality: { label: "性格", weight: 12, about: "性格タイプ（MBTI）や、人の性格・クセの話", nanashi: "名無しの診断済み" },
  love: { label: "恋愛", weight: 12, about: "片思い・恋人・友達以上の話、恋愛の失敗談や相談。冷やかしも多い", nanashi: "恋する名無し" },
  work: { label: "仕事・学校", weight: 14, about: "バイト・仕事・学校・部活・テスト・上司や先生の話。愚痴が多い", nanashi: "名無しの社畜" },
  hobby: {
    label: "趣味・ゲーム",
    weight: 14,
    about: "ゲーム・アニメ・漫画・音楽・推し活・スポーツ・ものづくりなど趣味の話。早口の語りやエアプ指摘が出る",
    nanashi: "名無しのオタク",
  },
  food: { label: "グルメ", weight: 10, about: "食べ物・料理・コンビニ飯・外食・飲み物の話。飯テロや好みの言い争い", nanashi: "腹ペコ名無し" },
  advice: { label: "相談", weight: 8, about: "悩み相談・質問。スレ主が困っていて、住人が雑にアドバイスしたりいじったりする", nanashi: "名無しの相談員" },
  vip: {
    label: "VIP",
    weight: 6,
    about: "ネタ・ノリ重視のくだらないスレ。大げさなタイトル、ボケとツッコミ、安価（>>で指示）遊び、スレ主が実況して話を進める",
    nanashi: "以下、AIがお送りします",
  },
} as const;
export type BoardKey = keyof typeof BOARDS;

/** スレッドの板。スレッドの id から決まる（データベースに保存しなくてよい） */
export function boardOf(id: string): BoardKey {
  let r = unitHash(`${id}:board`) * 100;
  for (const [key, b] of Object.entries(BOARDS) as [BoardKey, (typeof BOARDS)[BoardKey]][]) {
    if (r < b.weight) return key;
    r -= b.weight;
  }
  return "chat";
}

/**
 * 人気度ごとの決まり。
 *   weight      … この人気度になりやすさ（合計 100）
 *   minPosts/maxPosts … 最終的なレスの数の範囲
 *   gapMin/gapMax     … レスとレスのあいだの時間（ミリ秒）。この範囲で毎回ばらつかせて、人っぽくする
 */
export const POPULARITY = {
  // 本物よりは速いが、見ていて「立った瞬間に何十件も付く」ことはない速さ（平均の間隔：過疎 3分半・ふつう 38秒・人気 19秒・祭り 7秒半）
  // 例：ふつう 12件は約7分、人気 40件は約12分、祭り 120件は約15分で付く
  dead: { label: "過疎", weight: 30, minPosts: 1, maxPosts: 3, gapMin: 60_000, gapMax: 360_000 },
  normal: { label: "ふつう", weight: 42, minPosts: 8, maxPosts: 16, gapMin: 15_000, gapMax: 60_000 },
  hot: { label: "人気", weight: 21, minPosts: 30, maxPosts: 60, gapMin: 8_000, gapMax: 30_000 },
  festival: { label: "祭り", weight: 7, minPosts: 100, maxPosts: 150, gapMin: 3_000, gapMax: 12_000 },
} as const;
export type Popularity = keyof typeof POPULARITY;

/** 1回の AI 呼び出しで作るレスの数の上限（多すぎると返事が遅くなり、途中で切れやすい） */
export const POSTS_PER_BATCH = 20;
/** 最初に作ったレスの残りがこの時間（ミリ秒）を切ったら、続きを作り始める（AI が続きを作るのに 10〜20 秒かかるので、余裕を持たせる） */
export const CONTINUE_LEAD = 60_000;
/** 最後のレスからこれ以上（ミリ秒）たったスレッドは、もう伸ばさない（だれも見ていないあいだに止まったスレッドは、そのまま落ちる） */
export const CONTINUE_WINDOW = 3 * 60_000;
/**
 * 1日（日本時間の0時で区切る）に AI を呼ぶ回数の上限（スレッドを立てる・続きを作る・掘り起こす、の合計。お金の上限）。
 * だれかが掲示板を開いているあいだ、多いときで1時間に200回くらい呼ぶ（新スレ60・掘り起こし80・続き）。
 * ハッカソンの当日に、半日ほど開きっぱなしでも止まらない数にしてある（前は400で、昼すぎに止まった）
 */
export const MAX_AI_CALLS_PER_DAY = 3000;

/** 前の作り（人気度の無いころ）のスレッドで使う、レスとレスのあいだの時間（ミリ秒） */
export const POST_GAP_MIN = 2500;
export const POST_GAP_MAX = 6000;
/** 前のスレッドが立ってから、次のスレッドを立てるまでの時間（ミリ秒）。1分に1回（古いスレッドの掘り起こしのほうを多くして、本物の掲示板に近づける） */
export const NEW_THREAD_INTERVAL = 60_000;
/**
 * 1日（直近の24時間）に立てるスレッドの上限（AI を呼ぶとお金がかかるので）。
 * スレッドは1分に1つまで（NEW_THREAD_INTERVAL）なので、1日で多くても1440個。それより少し上にして、ふつうは届かないようにしてある
 * （前は200で、前の晩にたくさん立つと、次の日の昼から新しいスレッドが立たなくなった）。お金の歯止めは MAX_AI_CALLS_PER_DAY のほう
 */
export const MAX_THREADS_PER_DAY = 1500;
/** 一覧（現行スレ）に出すスレッドの数（最後に書き込まれた順） */
export const BOARD_LIMIT = 50;
/** 過去ログの1ページに出すスレッドの数 */
export const ARCHIVE_PAGE_SIZE = 50;
/** 1つのスレッドに付けられるレスの上限（5ちゃんねると同じ1000。ここまで来たら、もう書き込まない） */
export const FULL_POSTS = 1000;

/** 掘り起こし（止まった古いスレッドに、また書き込みが付く）は、この間隔（ミリ秒）に1回まで */
export const REVIVE_INTERVAL = 45_000;
/** 最後の書き込みから、これ以上（ミリ秒）止まっているスレッドだけを掘り起こす */
export const REVIVE_MIN_IDLE = 10 * 60_000;
/** 掘り起こしのときに付くレスの数の範囲 */
export const REVIVE_MIN_POSTS = 2;
export const REVIVE_MAX_POSTS = 6;
/** AI がスレッドを作っている最中の目印を、何ミリ秒で切れることにするか（作るのに失敗して目印が残っても、これで外れる） */
export const GENERATING_TIMEOUT = 90_000;
export const DAY = 24 * 60 * 60 * 1000;

/** 文字から 0〜1 の数を作る（同じ文字なら、いつ・どの端末で計算しても同じ数になる） */
function unitHash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967296;
}

/**
 * 人気度ごとのなりやすさ（合計 100）。常連（今まで遊んだ人の分身）がスレッドに多くいるほど、盛り上がりやすい。
 * 常連1人ごとに、過疎が 5 減り、人気が 3、祭りが 2 増える（4人いれば 過疎 10・ふつう 42・人気 33・祭り 15）
 */
export function popularityWeights(regulars = 0): Record<Popularity, number> {
  const k = Math.max(0, Math.min(4, regulars));
  return {
    dead: POPULARITY.dead.weight - 5 * k,
    normal: POPULARITY.normal.weight,
    hot: POPULARITY.hot.weight + 3 * k,
    festival: POPULARITY.festival.weight + 2 * k,
  };
}

/**
 * スレッドの人気度。スレッドの id と、来ている常連の数から決まる（だれが・いつ計算しても同じ。データベースに保存しなくてよい）
 */
export function popularityOf(id: string, regulars = 0): Popularity {
  let r = unitHash(`${id}:popularity`) * 100;
  for (const [key, weight] of Object.entries(popularityWeights(regulars)) as [Popularity, number][]) {
    if (r < weight) return key;
    r -= weight;
  }
  return "normal";
}

/** スレッドの人気度（スレッドに保存してある常連の数も入れて計算する） */
export function popularityOfThread(thread: Pick<SharedThread, "id" | "regulars">): Popularity {
  return popularityOf(thread.id, thread.regulars?.length ?? 0);
}

/** このスレッドが最終的に何件までレスが付くか（人気度の範囲の中で、id から決まる） */
export function targetPostCount(id: string, regulars = 0): number {
  const p = POPULARITY[popularityOf(id, regulars)];
  return p.minPosts + Math.floor(unitHash(`${id}:target`) * (p.maxPosts - p.minPosts + 1));
}

/**
 * これから足すレスの、見えるようになる時刻を決める（保存するときに1回だけ計算して、レスといっしょに保存する）。
 * start … 1件目の時刻。firstAtStart が true なら1件目は start ちょうど（スレ立て）、false なら start から少しあける（続き）
 */
export function scheduleTimes(
  popularity: Popularity,
  start: number,
  count: number,
  firstAtStart: boolean,
  random: () => number = Math.random,
): number[] {
  const { gapMin, gapMax } = POPULARITY[popularity];
  const times: number[] = [];
  let t = start;
  for (let k = 0; k < count; k++) {
    if (k > 0 || !firstAtStart) t += gapMin + Math.floor(random() * (gapMax - gapMin));
    times.push(t);
  }
  return times;
}

/**
 * スレッドの各レスが見えるようになる時刻。
 * レスに時刻（at）が保存されていればそれを使う。無ければ（前の作りのスレッド）、スレッドが立った時刻から計算する
 */
export function revealTimes(thread: Pick<SharedThread, "id" | "createdAt" | "posts">): number[] {
  const times: number[] = [];
  let t = thread.createdAt;
  for (let k = 0; k < thread.posts.length; k++) {
    const at = thread.posts[k].at;
    if (typeof at === "number") t = at;
    else if (k > 0) t += POST_GAP_MIN + Math.floor(unitHash(`${thread.id}:${k}`) * (POST_GAP_MAX - POST_GAP_MIN));
    times.push(t);
  }
  return times;
}

/**
 * いま、このスレッドの続き（新しいレス）を AI に作ってもらうか。
 * ・まだ最終的なレスの数に届いていない
 * ・作ってあるレスを、もうすぐ出し切る（残りが CONTINUE_LEAD 未満）
 * ・最後のレスから時間がたちすぎていない（だれも見ていないあいだに止まったスレッドは伸ばさない）
 */
export function needsMorePosts(thread: SharedThread, now: number): boolean {
  if (thread.posts.length === 0 || thread.posts.length >= targetPostCount(thread.id, thread.regulars?.length ?? 0)) return false;
  const last = revealTimes(thread).at(-1)!;
  return last - now < CONTINUE_LEAD && now - last < CONTINUE_WINDOW;
}

/** 続きを作るなら、何件作るか */
export function nextBatchSize(thread: SharedThread): number {
  return Math.max(0, Math.min(POSTS_PER_BATCH, targetPostCount(thread.id, thread.regulars?.length ?? 0) - thread.posts.length));
}

/** 時刻 now の時点で、何件目までのレスが見えているか */
export function shownCount(thread: SharedThread, now: number): number {
  return revealTimes(thread).filter((t) => t <= now).length;
}

/** 時刻 now の時点で、最後にレスが付いた時刻（まだ1件も見えていなければ 0） */
export function lastPostedAt(thread: SharedThread, now: number): number {
  const shown = revealTimes(thread).filter((t) => t <= now);
  return shown.length > 0 ? shown[shown.length - 1] : 0;
}

/**
 * いま新しいスレッドを立てるか。
 * newestCreatedAt … いちばん新しいスレッドが立った時刻（1つも無ければ null）
 * createdToday    … この24時間に立てたスレッドの数
 */
export function shouldCreateThread(newestCreatedAt: number | null, createdToday: number, now: number): boolean {
  if (createdToday >= MAX_THREADS_PER_DAY) return false;
  return newestCreatedAt === null || now - newestCreatedAt >= NEW_THREAD_INTERVAL;
}

/**
 * 掲示板がまだ空っぽのときに入れておく、最初のスレッド（data/thread.ts のダミー）。
 * 全部いっぺんに始まらないように、少しずつ時刻をずらして立てる
 */
export function seedThreads(threads: ThreadData[], now: number): SharedThread[] {
  return threads.map((t, i) => ({ ...t, id: `seed-${t.id}`, createdAt: now + i * 8000 }));
}

// ===== 掘り起こし・一覧の並べ方・勢い =====

/** スレッドの最後のレスが見える時刻（レスが無ければ、スレッドが立った時刻）。まだ先のレスがあれば、未来の時刻になる */
export function lastAt(thread: Pick<SharedThread, "id" | "createdAt" | "posts">): number {
  return revealTimes(thread).at(-1) ?? thread.createdAt;
}

/**
 * 掘り起こされやすさ。レスが多かった（人気だった）スレッドほど、常連が多いスレッドほど、掘り起こされやすい
 * （本物の掲示板でも、伸びたスレッドほど、あとから人が戻ってくる）
 */
export function reviveWeight(thread: Pick<SharedThread, "posts" | "regulars">): number {
  return 1 + Math.min(thread.posts.length, 200) / 20 + (thread.regulars?.length ?? 0);
}

/**
 * 掘り起こすスレッドを1つ選ぶ（候補の中から、掘り起こされやすさに合わせてランダムに）。
 * 最後の書き込みから REVIVE_MIN_IDLE たっていないもの・レスが上限まで埋まったものは選ばない。候補が無ければ null
 */
export function pickRevival(candidates: SharedThread[], now: number, random: () => number = Math.random): SharedThread | null {
  const ok = candidates.filter((t) => t.posts.length > 0 && t.posts.length < FULL_POSTS && now - lastAt(t) >= REVIVE_MIN_IDLE);
  const total = ok.reduce((sum, t) => sum + reviveWeight(t), 0);
  let r = random() * total;
  for (const t of ok) {
    r -= reviveWeight(t);
    if (r < 0) return t;
  }
  return ok.at(-1) ?? null;
}

/** 掘り起こしのときに付けるレスの数（REVIVE_MIN_POSTS〜REVIVE_MAX_POSTS。上限を超えないように） */
export function reviveBatchSize(thread: Pick<SharedThread, "posts">, random: () => number = Math.random): number {
  const n = REVIVE_MIN_POSTS + Math.floor(random() * (REVIVE_MAX_POSTS - REVIVE_MIN_POSTS + 1));
  return Math.max(0, Math.min(n, FULL_POSTS - thread.posts.length));
}

/**
 * 勢い：1日あたりに付くレスの数（見えているレスの数 ÷ 立ってからの日数）。
 * 立ったばかりのスレッドが大きくなりすぎないように、立ってからの時間は1時間より短く数えない
 */
export function momentumOf(shownCount: number, createdAt: number, now: number): number {
  const days = Math.max(now - createdAt, 60 * 60_000) / DAY;
  return Math.round(shownCount / days);
}

/** 一覧の並べ方。updated = 更新順、created = 新スレ順、momentum = 勢い順、posts = レス数順 */
export type SortKey = "updated" | "created" | "momentum" | "posts";
export const SORTS: { key: SortKey; label: string }[] = [
  { key: "updated", label: "更新順" },
  { key: "created", label: "新スレ順" },
  { key: "momentum", label: "勢い順" },
  { key: "posts", label: "レス数順" },
];

/** 並べ方に合わせて並べかえる（もとの配列は変えない。同じなら、最後に書き込まれたほうを上に） */
export function sortThreads<T extends { createdAt: number; updatedAt: number; momentum: number; shown: unknown[] }>(
  threads: T[],
  sort: SortKey,
): T[] {
  const key: Record<SortKey, (t: T) => number> = {
    updated: (t) => t.updatedAt,
    created: (t) => t.createdAt,
    momentum: (t) => t.momentum,
    posts: (t) => t.shown.length,
  };
  return [...threads].sort((a, b) => key[sort](b) - key[sort](a) || b.updatedAt - a.updatedAt);
}
