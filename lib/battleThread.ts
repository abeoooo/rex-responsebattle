// このファイルは何をするか：
// 終わったレスバ（Battle）を、「AIの掲示板」（/thread）に立てるスレッドの形に変える。
//   ・タイトルは「【レスバ】最初のつぶやき」
//   ・住人は、レスバに出た分身（名前・タイプ・Discord のアイコン）
//   ・レスは、レスバの発言を順番に。言い返した相手の直前のレスに「>>番号」を付ける
//   ・勝ち負けや順位は書かない（掲示板では、言い合いそのものを読んでもらう）
// API（app/api/battle/route.ts）から使う。画面やデータベースに頼らないので、単体テスト（tests/battleThread.test.ts）もできる。
// ※ 人物メモ（persona）は掲示板に出さない（AI への指示文にだけ使うもの）。

import type { Battle } from "@/types";
import type { Resident, ThreadData, ThreadPost } from "@/data/thread";
import { isDiscordIconUrl } from "./roomRules.ts";

/** レスバのスレッド。住人はスレッドごとに違うので、スレッドに持たせる */
export type BattleThread = Omit<ThreadData, "id"> & { residents: Resident[] };

const MAX_NAME = 20;
const MAX_TITLE = 60;

/** 文字から、2ちゃんねる風の ID（8文字）を作る。同じ名前なら同じ ID になる */
function pseudoId(text: string): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  let h = 2166136261;
  let id = "";
  for (let i = 0; i < 8; i++) {
    for (const c of `${text}:${i}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    id += chars[(h >>> 0) % chars.length];
  }
  return id;
}

/** 名前を掲示板に出せる形にする（改行を消して、長すぎれば切る。空なら「名無し」） */
const cleanName = (name: unknown) =>
  (typeof name === "string" ? name.replace(/\s+/g, " ").trim().slice(0, MAX_NAME) : "") || "名無し";

/** レスバを、掲示板のスレッドの形に変える */
export function battleToThread(battle: Battle, opening: string): BattleThread {
  const residents: Resident[] = battle.avatars.map((a) => {
    const name = cleanName(a.name);
    return {
      name,
      type: a.profile?.type ?? "????",
      id: pseudoId(name),
      // アイコンは Discord の画像だけ出す（ほかの URL だと、知らないサイトに見た人の情報が渡ってしまうため）
      ...(isDiscordIconUrl(a.iconUrl) ? { iconUrl: a.iconUrl } : {}),
    };
  });

  // レスバの発言。言い返した相手が、その前に最後に書き込んだレスへ「>>番号」を付ける
  const lastPostOf = new Map<number, number>(); // 住人の番号 → 最後に書き込んだレスの番号（1から）
  const posts: ThreadPost[] = battle.turns.map((t, i) => {
    const replyTo = i > 0 ? lastPostOf.get(t.target) : undefined;
    lastPostOf.set(t.speaker, i + 1);
    return { author: t.speaker, text: replyTo ? `>>${replyTo}\n${t.text}` : t.text };
  });

  const title = `【レスバ】${opening.replace(/\s+/g, " ").trim()}`.slice(0, MAX_TITLE);
  return { title, createdBy: 0, posts, residents };
}
