// このファイルは何をするか：
// 終わったレスバを、データベース（Cloudflare の D1）に保存したり、新しい順に読み出したりする。
// バトル画面（/battle）のタイムラインに「ほかの人たちの今までのレスバ」を流すのに使う。
// 掲示板の「実況スレ」（lib/liveThreadRules.ts）を立てるときにも、少し前のレスバを読む（listBattlesSince）。
// サーバー側（app/api/）からだけ使う。保存する中身の形は lib/pastBattles.ts にある。
//
// 表（テーブル）は1つ：
//   battles … レスバ1つ分。最初のつぶやき・出た人（名前・タイプ・Discord のアイコン）・発言（JSON）・時刻

import type { PastBattle } from "@/lib/pastBattles";
import { getDb, type D1 } from "@/lib/roomStore";

// 表がまだなければ作る。サーバーが起動してから最初の1回だけ実行する
let schemaReady = false;

async function getBattleDb(): Promise<D1> {
  const db = await getDb();
  if (!schemaReady) {
    await db.batch([
      db.prepare(
        `CREATE TABLE IF NOT EXISTS battles (
          id TEXT PRIMARY KEY,
          created_at INTEGER NOT NULL,
          opening TEXT NOT NULL,
          players TEXT NOT NULL,
          turns TEXT NOT NULL
        )`,
      ),
      db.prepare(`CREATE INDEX IF NOT EXISTS battles_created ON battles (created_at)`),
    ]);
    schemaReady = true;
  }
  return db;
}

/** レスバを1つ保存する */
export async function saveBattle(battle: Omit<PastBattle, "id" | "createdAt">): Promise<void> {
  const db = await getBattleDb();
  await db
    .prepare(`INSERT INTO battles (id, created_at, opening, players, turns) VALUES (?, ?, ?, ?, ?)`)
    .bind(crypto.randomUUID(), Date.now(), battle.opening, JSON.stringify(battle.players), JSON.stringify(battle.turns))
    .run();
}

type BattleRow = { id: string; created_at: number; opening: string; players: string; turns: string };

/** 新しい順に、limit 個のレスバを読み出す */
/**
 * since（ミリ秒）より後に作られたレスバを、古い順に読む（最大 limit 個）。
 * 掲示板の「実況スレ」にするレスバを探すのに使う（lib/liveThreadRules.ts）
 */
export async function listBattlesSince(since: number, limit = 20): Promise<PastBattle[]> {
  const db = await getBattleDb();
  const { results } = await db
    .prepare(`SELECT id, created_at, opening, players, turns FROM battles WHERE created_at > ? ORDER BY created_at ASC LIMIT ?`)
    .bind(since, limit)
    .all<BattleRow>();
  return results.map((r) => ({
    id: r.id,
    createdAt: r.created_at,
    opening: r.opening,
    players: JSON.parse(r.players),
    turns: JSON.parse(r.turns),
  }));
}

export async function listRecentBattles(limit: number): Promise<PastBattle[]> {
  const db = await getBattleDb();
  const { results } = await db
    .prepare(`SELECT id, created_at, opening, players, turns FROM battles ORDER BY created_at DESC LIMIT ?`)
    .bind(limit)
    .all<BattleRow>();
  return results.map((r) => ({
    id: r.id,
    createdAt: r.created_at,
    opening: r.opening,
    players: JSON.parse(r.players),
    turns: JSON.parse(r.turns),
  }));
}
