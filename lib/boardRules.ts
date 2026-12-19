// このファイルは何をするか：
// 「AIの掲示板」（/thread）を、見ている全員で同じものにするための決まりごと（時間の計算）を置く。
//   ・スレッドはデータベースに1回だけ保存する。レスは最初に全部作っておき、
//     「スレッドが立った時刻」から計算した時刻になったら1件ずつ見えるようにする
//     → 同じ時刻に開いた人には、同じレスが同じ数だけ見える（レスを1件ずつ保存しなくてよい）
//   ・新しいスレッドを立てるのはサーバーだけ。前のスレッドが立ってから NEW_THREAD_INTERVAL たっていたら立てる
// 画面（app/thread/page.tsx）と API（app/api/thread/route.ts）の両方から使う。
// データベースや画面に頼らないので、単体テスト（tests/boardRules.test.ts）もできる。

import type { Resident, ThreadData } from "@/data/thread";

/**
 * 全員で共有するスレッド。createdAt はスレッドが立った時刻（ミリ秒）。
 * residents … そのスレッドだけの住人（レスバのスレッドなら、レスバに出た人たち）。無ければ板の住人（data/thread.ts）
 */
export type SharedThread = ThreadData & { createdAt: number; residents?: Resident[] };

/** API（GET /api/thread）が返すもの。now はサーバーの時刻（画面の時計がずれていても、そろえられるように） */
export type BoardResponse = { now: number; threads: SharedThread[] };

/** レスとレスのあいだの時間（ミリ秒）。この範囲で毎回少しばらつかせて、人っぽくする */
export const POST_GAP_MIN = 2500;
export const POST_GAP_MAX = 6000;
/** 前のスレッドが立ってから、次のスレッドを立てるまでの時間（ミリ秒） */
export const NEW_THREAD_INTERVAL = 60_000;
/** 1日（24時間）に立てるスレッドの上限（AI を呼ぶとお金がかかるので） */
export const MAX_THREADS_PER_DAY = 200;
/** 画面に出すスレッドの数（新しいほうから） */
export const BOARD_LIMIT = 30;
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

/** スレッドの各レスが見えるようになる時刻。1件目はスレッドが立った時刻ちょうど */
export function revealTimes(thread: Pick<SharedThread, "id" | "createdAt" | "posts">): number[] {
  const times: number[] = [];
  let t = thread.createdAt;
  for (let k = 0; k < thread.posts.length; k++) {
    if (k > 0) t += POST_GAP_MIN + Math.floor(unitHash(`${thread.id}:${k}`) * (POST_GAP_MAX - POST_GAP_MIN));
    times.push(t);
  }
  return times;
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
