// このファイルは何をするか：
// ほかの人たちの「今までのレスバ」を、バトル画面（/battle）のタイムラインに流すための決まりごと。
//   ・終わったレスバを、保存する形（PastBattle）に変える（toPastBattle）
//     名前・タイプ・Discord のアイコン・最初のつぶやき・発言だけを残す。人物メモ（persona）や採点は残さない
//   ・タイムラインに出す時刻の文字（「5分」「3時間」「12月18日」）を作る（agoLabel）
//   ・いま見ている自分のレスバと同じものかを確かめる（isSameBattle。自分のレスバを二重に出さないため）
// 保存・読み出しは lib/battleStore.ts、API は app/api/battles/route.ts。
// 画面やデータベースに頼らないので、単体テスト（tests/pastBattles.test.ts）もできる。

import type { Battle, PlayerIndex } from "@/types";
import { isDiscordIconUrl } from "./roomRules.ts";

/** レスバに出た人（タイムラインに出す分だけ） */
export type PastPlayer = { name: string; type: string; iconUrl?: string };
/** レスバの発言（タイムラインに出す分だけ） */
export type PastTurn = { speaker: PlayerIndex; target: PlayerIndex; text: string };
/** 保存しておく「今までのレスバ」1つ分 */
export type PastBattle = { id: string; createdAt: number; opening: string; players: PastPlayer[]; turns: PastTurn[] };

/** タイムラインに流すレスバの数。ふだん（自分のレスバの合間に流す）は少なめ、見るだけモード（lib/browseMode.ts）は多め */
export const TIMELINE_LIMIT = 10;
export const BROWSE_LIMIT = 50;
/** /api/battles が一度に返すレスバの数。URL に ?all=1 が付いていたら（見るだけモード）、多めに返す */
export const pastBattleLimit = (params: URLSearchParams) => (params.get("all") === "1" ? BROWSE_LIMIT : TIMELINE_LIMIT);

const MAX_NAME = 20;
const MAX_OPENING = 60;
const MAX_TEXT = 300;

/** 名前を出せる形にする（改行を消して、長すぎれば切る。空なら「名無し」） */
const cleanName = (name: unknown) =>
  (typeof name === "string" ? name.replace(/\s+/g, " ").trim().slice(0, MAX_NAME) : "") || "名無し";

/** 終わったレスバを、保存する形に変える（id と createdAt は保存するときに付ける） */
export function toPastBattle(battle: Battle, opening: string): Omit<PastBattle, "id" | "createdAt"> {
  return {
    opening: opening.trim().slice(0, MAX_OPENING),
    players: battle.avatars.map((a) => ({
      name: cleanName(a.name),
      type: a.profile?.type ?? "",
      // アイコンは Discord の画像だけ残す（ほかの URL だと、見た人の情報が知らないサイトに渡ってしまうため）
      ...(isDiscordIconUrl(a.iconUrl) ? { iconUrl: a.iconUrl } : {}),
    })),
    turns: battle.turns.map((t) => ({ speaker: t.speaker, target: t.target, text: t.text.slice(0, MAX_TEXT) })),
  };
}

/** タイムラインに出す時刻の文字（1時間までは「○分」、1日までは「○時間」、それより前は「○月○日」） */
export function agoLabel(createdAt: number, now: number): string {
  const min = Math.max(1, Math.floor((now - createdAt) / 60_000));
  if (min < 60) return `${min}分`;
  const hour = Math.floor(min / 60);
  if (hour < 24) return `${hour}時間`;
  const d = new Date(createdAt);
  return `${d.getMonth() + 1}月${d.getDate()}日`;
}

/** 自分がいま見ているレスバと同じものか（最初のつぶやきと、1人目の名前が同じなら同じとみなす） */
export function isSameBattle(past: PastBattle, opening: string | null, firstName: string | undefined): boolean {
  return opening !== null && past.opening === opening.trim().slice(0, MAX_OPENING) && past.players[0]?.name === cleanName(firstName);
}
