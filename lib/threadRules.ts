// このファイルは何をするか：
// 「AIの掲示板」で、AI（Claude）に新しいスレッドを立ててもらうときのルールを置く。
//   ・画面から届いたリクエストのチェック（parseThreadRequest）
//   ・AI への指示文（THREAD_SYSTEM_PROMPT / buildThreadPrompt）
//   ・AI に返してもらう JSON の形（THREAD_SCHEMA）
//   ・AI の返事のチェックと手直し（parseGeneratedThread）
// API（app/api/thread/route.ts）から使う。画面やライブラリに頼らないので、単体テスト（tests/threadRules.test.ts）もできる。

import type { ThreadPost } from "@/data/thread";

/** 使うモデル。環境変数 THREAD_MODEL で変えられる */
export const DEFAULT_THREAD_MODEL = "claude-haiku-5-5";

/** 住人の数・名前の長さ・既存タイトルの数などの上限（変なリクエストで AI を呼ばないため） */
export const MAX_RESIDENTS = 8;
export const MAX_NAME_LENGTH = 20;
export const MAX_EXISTING_TITLES = 30;
export const MAX_TITLE_LENGTH = 60;
/** 1スレッドのレス数・1レスの長さ */
export const MIN_POSTS = 3;
export const MAX_POSTS = 12;
export const MAX_POST_LENGTH = 200;

/** スレッドを立てる住人の情報（画面から届く） */
export type ThreadResident = { name: string; type: string };

/** 画面から届くリクエスト */
export type ThreadRequest = {
  residents: ThreadResident[];
  existingTitles: string[]; // もう立っているスレッドのタイトル（同じ話題にならないように AI に伝える）
};

/** AI が作ったスレッド（id はまだ付いていない） */
export type GeneratedThread = { title: string; createdBy: number; posts: ThreadPost[] };

const TYPE_PATTERN = /^[EI][SN][TF][JP]$/;

/** 画面から届いたリクエストをチェックする。おかしければエラーを投げる */
export function parseThreadRequest(body: unknown): ThreadRequest {
  const b = body as { residents?: unknown; existingTitles?: unknown } | null;
  if (!b || !Array.isArray(b.residents) || b.residents.length === 0 || b.residents.length > MAX_RESIDENTS) {
    throw new Error(`residents（住人）を1〜${MAX_RESIDENTS}人送ってください`);
  }
  const residents = b.residents.map((r: unknown) => {
    const { name, type } = (r ?? {}) as { name?: unknown; type?: unknown };
    if (typeof name !== "string" || name.trim() === "" || name.length > MAX_NAME_LENGTH) {
      throw new Error(`住人の名前は1〜${MAX_NAME_LENGTH}文字にしてください`);
    }
    if (typeof type !== "string" || !TYPE_PATTERN.test(type)) {
      throw new Error("住人のタイプは INTJ のような4文字にしてください");
    }
    return { name: name.trim(), type };
  });
  const titles = Array.isArray(b.existingTitles) ? b.existingTitles : [];
  const existingTitles = titles
    .filter((t): t is string => typeof t === "string")
    .slice(0, MAX_EXISTING_TITLES)
    .map((t) => t.slice(0, MAX_TITLE_LENGTH * 2));
  return { residents, existingTitles };
}

/** AI への指示（どのリクエストでも同じ部分） */
export const THREAD_SYSTEM_PROMPT = `あなたは、匿名掲示板「MBTI板」の住人たちを演じる脚本家です。
住人の1人が新しいスレッドを立て、住人どうしがそこで雑談する様子を書いてください。

ルール：
- 2ちゃんねる風のくだけた口調で書く（「ｗ」「ワイ」「〜なんよ」「それな」など）。
- 住人はそれぞれ、自分のタイプ（MBTI）らしい考え方・話し方をする。
- 話題は、性格タイプの「あるある」や、日常の明るい雑談にする。
- スレッドのタイトルは40文字以内。もう立っているスレッドと同じ話題は避ける。
- レスは6〜9件。1件は1〜3行、だいたい60文字以内。改行は \\n で書く。
- 前のレスに返信するときは、本文の先頭に「>>番号」を書く（番号は1から数え、自分より前のレスだけ）。
- 1件目のレスはスレッドを立てた住人が書く。全員が少なくとも1回は書き込む。
- 悪口・差別・下品な話・実在の人物や団体・個人情報は書かない。
- createdBy と author には、住人一覧の番号を入れる。`;

/** AI への指示（リクエストごとに変わる部分：住人の一覧と、もう立っているスレッド） */
export function buildThreadPrompt(req: ThreadRequest): string {
  const residents = req.residents.map((r, i) => `${i}: ${r.name}（${r.type}）`).join("\n");
  const titles = req.existingTitles.length > 0 ? req.existingTitles.map((t) => `- ${t}`).join("\n") : "（まだない）";
  return `住人一覧（番号: 名前（タイプ））：
${residents}

もう立っているスレッド：
${titles}

住人の誰か1人が、新しいスレッドを1つ立ててください。`;
}

/** AI に返してもらう JSON の形（JSON Schema） */
export const THREAD_SCHEMA = {
  type: "object",
  properties: {
    title: { type: "string", description: "スレッドのタイトル（40文字以内）" },
    createdBy: { type: "integer", description: "スレッドを立てた住人の番号" },
    posts: {
      type: "array",
      items: {
        type: "object",
        properties: {
          author: { type: "integer", description: "書き込んだ住人の番号" },
          text: { type: "string", description: "本文。改行は \\n" },
        },
        required: ["author", "text"],
        additionalProperties: false,
      },
    },
  },
  required: ["title", "createdBy", "posts"],
  additionalProperties: false,
} as const;

/**
 * AI の返事（JSON をパースしたもの）をチェックして、画面で使える形に整える。
 * 番号が範囲外のレスや空のレスは捨て、長すぎる文は切る。使えるレスが少なすぎればエラーを投げる。
 */
export function parseGeneratedThread(raw: unknown, residentCount: number): GeneratedThread {
  const r = raw as { title?: unknown; createdBy?: unknown; posts?: unknown } | null;
  const inRange = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) < residentCount;

  if (!r || typeof r.title !== "string" || r.title.trim() === "") throw new Error("タイトルがありません");
  if (!inRange(r.createdBy)) throw new Error("スレッドを立てた住人の番号がおかしいです");
  if (!Array.isArray(r.posts)) throw new Error("レスがありません");

  const posts: ThreadPost[] = r.posts
    .map((p: unknown) => (p ?? {}) as { author?: unknown; text?: unknown })
    .filter((p): p is { author: number; text: string } => inRange(p.author) && typeof p.text === "string" && p.text.trim() !== "")
    .slice(0, MAX_POSTS)
    .map((p) => ({ author: p.author, text: p.text.trim().slice(0, MAX_POST_LENGTH) }));
  if (posts.length < MIN_POSTS) throw new Error(`レスが${MIN_POSTS}件より少ないです`);

  // 1件目はスレッドを立てた住人が書いたことにする
  posts[0] = { ...posts[0], author: r.createdBy };
  return { title: r.title.trim().slice(0, MAX_TITLE_LENGTH), createdBy: r.createdBy, posts };
}
