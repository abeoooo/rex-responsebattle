// このファイルは何をするか：
// レスバの要約（200〜300字）を作る。API（app/api/battle/route.ts）が、レスバができたあとに呼ぶ。
// - summarySystemPrompt / buildSummaryPrompt：AI に要約を書かせる指示文（勝ち負け・点数には触れさせない）
// - parseSummary：AI の返事から要約の文だけを取り出す。300字より長ければ切り、200字より短ければ null（作り直しの合図）
// - dataSummary：発言データから作る要約。AI が作れなかったときの代わり（USE_MOCK=true のダミーにも使う）。必ず200〜300字になる
// APIキーは使わない。このファイルはサーバーにもブラウザにも依存しない（テストしやすいように純粋な関数だけ）。

import type { Battle } from "@/types";

/** 要約の長さ（字）。AI への指示と、返事の確認の両方で使う */
export const SUMMARY_MIN = 200;
export const SUMMARY_MAX = 300;

export const summarySystemPrompt = `あなたは「AI分身レスバ」の編集者です。
レスバの発言を読んで、あとから読む人にもわかる要約を書きます。

ルール:
- 日本語で、270字前後にする。${SUMMARY_MIN}字より短くしてはいけない（${SUMMARY_MAX}字を超えてもいけない）
- 最初の文で、誰と誰が何についてレスバしているかを書く（例：「○○と△△が、□□は美味しいかをめぐって言い合っています。」）
- そのあと、主な論点の流れを書く
- 発言を「」でそのまま引用しない。内容を言い換えて、要約の文章にする（ふつうの文章として読める要約にする）
- 勝者の判定・点数・ダメージの数字には触れない。どちらが優勢だったかは書いてよい
- 同じ言い回しを何度も繰り返さない
- 発言に書かれていないことは足さない（事実だけ）
- 出力は次のJSON形式だけ。前後に説明文を付けない:
{"summary": "要約の文"}`;

/** AI に渡すユーザー側の文：参加者と、発言の全文（順番どおり） */
export function buildSummaryPrompt(battle: Battle): string {
  const members = battle.avatars.map((a, i) => `speaker ${i}: ${a.name}（${a.type}）`).join("\n");
  const lines = battle.turns.map((t, i) => `${i + 1}. ${battle.avatars[t.speaker].name}: ${t.text}`).join("\n");
  return `登場人物:
${members}

発言（順番どおり）:
${lines}

上のレスバを、270字前後（${SUMMARY_MIN}字以上${SUMMARY_MAX}字以内）の要約にしてください。`;
}

/** 作り直すときに、前の返事が短すぎたことを AI に伝えるための一文（buildSummaryPrompt の後ろに付ける） */
export const SUMMARY_RETRY_HINT = `\n\n前回の要約は${SUMMARY_MIN}字より短くなりました。今度は270字前後で、${SUMMARY_MIN}字以上${SUMMARY_MAX}字以内に書き直してください。`;

/**
 * 300字より長いときは、300字以内で、いちばん後ろの「。」で切る（200字より前にしか「。」がなければ、そのまま300字で切る）
 */
function fitToMax(text: string): string {
  if (text.length <= SUMMARY_MAX) return text;
  const cut = text.slice(0, SUMMARY_MAX);
  const end = cut.lastIndexOf("。");
  return end >= SUMMARY_MIN ? cut.slice(0, end + 1) : cut;
}

/**
 * AI の返事から要約の文を取り出す。形がおかしい・200字より短いときは null（作り直す合図）
 */
export function parseSummary(text: string): string | null {
  // 前後に余計な文字があっても { ... } の部分だけ取り出す
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end === -1) return null;

  let data: unknown;
  try {
    data = JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }

  const raw = (data as { summary?: unknown })?.summary;
  if (typeof raw !== "string") return null;
  const cleaned = raw.replace(/\s+/g, "").trim(); // 改行や空白は取る（文の中に区切りは要らない）
  if (cleaned.length < SUMMARY_MIN) return null;
  return fitToMax(cleaned);
}

/** 発言の文を、長すぎないように短くする（話題を示す一言だけに使う） */
const shorten = (text: string, max = 40) => (text.length > max ? `${text.slice(0, max)}…` : text);

/** 足りないときに足す、締めの文（短い要約を200字以上にするため） */
const FILLER_SENTENCES = [
  "どちらも引かずに、言葉をぶつけ合いました。",
  "一言ごとに話の向きが変わり、目が離せない展開でした。",
  "相手の言葉をひっくり返そうとする場面が、何度も続きました。",
  "最後の最後まで、勝ち気な言い合いが続きました。",
  "読み返すと、それぞれの言い分がよくわかる内容です。",
];

/**
 * 発言データから作る要約。AI が作れなかったときの代わりに使う（USE_MOCK=true のダミーにも使う）。
 * 参加者・最初のつぶやき・途中の発言・いちばん強い一言を並べ、200字より短ければ締めの文を足す。必ず200〜300字になる
 */
export function dataSummary(battle: Battle): string {
  const names = battle.avatars.map((a) => a.name).join("・");
  const { turns } = battle;
  const n = turns.length;
  const first = turns[0];
  const picks = [Math.floor(n / 3), Math.floor((2 * n) / 3), n - 1].map((i) => turns[i]);
  const strongest = turns.reduce((best, t) => (t.damage > best.damage ? t : best), turns[0]);
  const name = (p: number) => battle.avatars[p]?.name ?? "だれか";

  // 与えたダメージの合計で、優勢な人を決める（数字は書かない）
  // （ダメージが数でないとき（壊れたデータ）は 0 として数える。優勢な人が決められなければ「互角」にする）
  const totals = battle.avatars.map((_, p) =>
    turns.filter((t) => t.speaker === p).reduce((sum, t) => sum + (Number.isFinite(t.damage) ? t.damage : 0), 0),
  );
  const top = totals.indexOf(Math.max(...totals));
  const tied = top < 0 || totals.filter((v) => v === totals[top]).length > 1;

  // 途中の流れは、同じ言い回しを繰り返さないように、場面ごとに違う文にする
  const middle = [
    `話の途中では、${name(picks[0].speaker)}が反撃に出て、流れが大きく変わりました。`,
    `${name(picks[1].speaker)}は相手の言葉を逆手に取り、場の空気をかき回しました。`,
    `終盤は、${name(picks[2].speaker)}が最後の一言で締めくくろうとする場面が続きました。`,
  ];
  const lead = tied ? "どちらも同じくらいの勢いで、一歩も引きませんでした。" : `全体では${name(top)}が優勢に言葉を重ねました。`;

  // 発言の文は引用せず、誰が話を動かしたかだけを言い換えて書く
  let text = [
    `${names}が、「${shorten(first.text, 30)}」という話題で言い合ったレスバです。`,
    `${name(first.speaker)}が最初に話を切り出しました。`,
    ...middle,
    lead,
    `いちばん強く響いたのは、${name(strongest.speaker)}の言葉でした。`,
  ].join("");
  for (const filler of FILLER_SENTENCES) {
    if (text.length >= SUMMARY_MIN) break;
    text += filler;
  }
  return fitToMax(text);
}
