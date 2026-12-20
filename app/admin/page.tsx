"use client";
// このファイルは何をするか：
// 管理画面（/admin）。運営の人が、いまどれくらい見られているか・遊ばれているかを見るための画面。見るだけで、何も書き換えない。
//   ・いま見ている端末（何台が、どの画面を。Discord でログインしている人は名前も）
//   ・今日の1時間ごとの見られ方（画面ごとの端末の数と、見ていたおおよその分数）
//   ・日ごとの遊ばれ方（部屋・診断・レスバ・投票）、よく遊んだ人
//   ・掲示板の AI を呼んだ回数と上限（上限に届くと掲示板が止まる。lib/boardRules.ts）
// 見られるのは管理者だけ（環境変数 ADMIN_DISCORD_IDS に書いた Discord アカウント。lib/adminServer.ts）。
//   ・数はサーバーが管理者にしか返さない（GET /api/admin）。この画面は、もらった数を出すだけ
//   ・ログインしていない人には「Discord でログイン」を、管理者でない人には、その人の Discord の ID を出す（登録するときに使う）
// 5秒ごとに読み直す。「見ている」の数え方は lib/adminRules.ts。
// ※ 運営が PC で見る画面なので、ほかの画面と違ってスマホ用の枠（components/Screen.tsx）は使わず、横に広く使う（スマホでは縦に並ぶ）。

import Link from "next/link";
import { useEffect, useState } from "react";
import { ACTIVE_WINDOW_MS, SCREENS, SCREEN_LABEL, beatsToMinutes, countByScreen, type AdminStats, type ScreenKey } from "@/lib/adminRules";

/** 読み直す間隔（ミリ秒） */
const REFRESH_MS = 5000;

type Me = { enabled: boolean; admin: boolean; me: { id: string; name: string } | null };
/** 大きい数字で出す画面（「その他」は一覧にだけ出す） */
const MAIN_SCREENS: ScreenKey[] = ["board", "disstter", "diagnosis", "host", "top"];

const hhmmss = (ms: number) => new Date(ms).toLocaleTimeString("ja-JP", { hour12: false });

export default function AdminPage() {
  const [me, setMe] = useState<Me | null>(null); // null = まだ聞いている
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [failed, setFailed] = useState(false); // 直近の読み込みに失敗した（前の数は出したままにする）

  // まず、管理者かどうかをサーバーに聞く
  useEffect(() => {
    let alive = true;
    fetch("/api/admin/me")
      .then((res) => res.json() as Promise<Me>)
      .then((data) => alive && setMe(data))
      .catch(() => alive && setMe({ enabled: false, admin: false, me: null }));
    return () => {
      alive = false;
    };
  }, []);

  // 管理者なら、5秒ごとに数を読み直す
  const isAdmin = me?.admin === true;
  useEffect(() => {
    if (!isAdmin) return;
    let alive = true;
    const load = () =>
      fetch("/api/admin")
        .then((res) => (res.ok ? (res.json() as Promise<AdminStats>) : Promise.reject(new Error(String(res.status)))))
        .then((data) => {
          if (!alive) return;
          setStats(data);
          setFailed(false);
        })
        .catch(() => alive && setFailed(true));
    load();
    const timer = setInterval(load, REFRESH_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [isAdmin]);

  return (
    <div className="min-h-dvh bg-zinc-50 text-zinc-900">
      <div className="mx-auto flex max-w-6xl flex-col gap-5 px-5 py-6">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-bold tracking-widest text-zinc-500">運営用</p>
            <h1 className="text-3xl font-black">管理画面</h1>
          </div>
          <div className="flex items-center gap-3 text-sm text-zinc-500">
            {stats && <span>{failed ? "読み込みに失敗しました（前の数を出しています）" : `${hhmmss(stats.now)} 時点・5秒ごとに更新`}</span>}
            <Link href="/" className="rounded-full border-2 border-zinc-300 bg-white px-4 py-2 font-bold text-zinc-700 active:bg-zinc-100">
              トップへ
            </Link>
          </div>
        </header>

        {me === null ? (
          <p className="animate-pulse text-zinc-500">確認しています…</p>
        ) : !isAdmin ? (
          <NotAdmin me={me} />
        ) : !stats ? (
          <p className={failed ? "text-red-600" : "animate-pulse text-zinc-500"}>{failed ? "読み込めませんでした。少し待つと、もう一度読み込みます。" : "読み込んでいます…"}</p>
        ) : (
          <Dashboard stats={stats} />
        )}
      </div>
    </div>
  );
}

/** 管理者でない人に出す案内 */
function NotAdmin({ me }: { me: Me }) {
  return (
    <Card title="この画面は、管理者だけが見られます">
      {!me.enabled ? (
        <p className="leading-relaxed text-zinc-700">
          Discord ログインの設定が入っていないので、だれも管理者になれません（手元の開発では、環境変数 DISCORD_CLIENT_ID・DISCORD_CLIENT_SECRET・ADMIN_DISCORD_IDS
          を入れると見られます）。
        </p>
      ) : !me.me ? (
        <div className="flex flex-col items-start gap-3">
          <p className="leading-relaxed text-zinc-700">管理者の Discord アカウントでログインしてください。</p>
          {/* ログインが済んだら、この画面に戻ってくる */}
          <a href="/api/auth/discord/login?next=/admin" className="rounded-full bg-[#5865F2] px-6 py-3 font-black text-white active:opacity-80">
            Discord でログイン
          </a>
        </div>
      ) : (
        <div className="flex flex-col gap-2 leading-relaxed text-zinc-700">
          <p>
            いまログインしている <b>{me.me.name}</b> さんは、管理者に登録されていません。
          </p>
          <p>
            あなたの Discord のユーザーID：<span className="rounded bg-zinc-100 px-2 py-1 font-mono">{me.me.id}</span>
          </p>
          <p className="text-sm text-zinc-500">管理者にするには、この ID を本番の環境変数 ADMIN_DISCORD_IDS に入れます（カンマ区切りで何人でも）。</p>
        </div>
      )}
    </Card>
  );
}

function Dashboard({ stats }: { stats: AdminStats }) {
  const byScreen = countByScreen(stats.viewers);
  const countOf = (screen: ScreenKey) => {
    const row = byScreen.find((r) => r.screen === screen);
    return row ? row.pc + row.phone : 0;
  };
  // 今日の1時間ごと：時間帯 → 画面 → 数、の形に直す（出すのは、だれかが見ていた時間帯だけ）
  const hours = [...new Set(stats.hours.map((h) => h.hour))].sort((a, b) => b - a);
  const cell = (hour: number, screen: ScreenKey) => stats.hours.find((h) => h.hour === hour && h.screen === screen);

  return (
    <>
      {/* いちばん上：いま見ている端末の数 */}
      <section className="grid grid-cols-2 gap-3 md:grid-cols-6">
        <BigNumber label="いま見ている端末" value={stats.viewers.length} unit="台" strong />
        {MAIN_SCREENS.map((s) => (
          <BigNumber key={s} label={SCREEN_LABEL[s]} value={countOf(s)} unit="台" />
        ))}
      </section>
      <p className="-mt-3 text-xs text-zinc-500">
        「いま」は、直近{Math.round(ACTIVE_WINDOW_MS / 1000)}秒のあいだに画面を開いていた端末です（タブを裏に回している端末は数えません。この管理画面も数えません）。
      </p>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="いま見ている端末">
          {stats.viewers.length === 0 ? (
            <Empty>いまは、だれも見ていません</Empty>
          ) : (
            <Table head={["画面", "端末", "ログイン中の人", "最後の知らせ"]}>
              {stats.viewers.map((v, i) => (
                <tr key={`${v.device}-${i}`} className="border-t border-zinc-100">
                  <Td strong>{SCREEN_LABEL[v.screen]}</Td>
                  <Td>
                    {v.kind === "phone" ? "スマホ" : "PC"} <span className="font-mono text-xs text-zinc-400">{v.device}</span>
                  </Td>
                  <Td>{v.user ?? <span className="text-zinc-400">—</span>}</Td>
                  <Td>{Math.max(0, Math.round((stats.now - v.lastAt) / 1000))}秒前</Td>
                </tr>
              ))}
            </Table>
          )}
        </Card>

        <Card title="掲示板の AI（上限に届くと、掲示板が止まります）">
          <Meter label="今日 AI を呼んだ回数（日本時間の0時に0に戻る）" value={stats.board.aiCalls} cap={stats.board.aiCap} unit="回" fullNote="上限に届いています。掲示板は止まっています。" />
          <Meter label="この24時間に立ったスレッド" value={stats.board.threads24h} cap={stats.board.threadCap} unit="個" fullNote="上限に届いています。新しいスレッドは立ちません。" />
        </Card>
      </div>

      <Card title="今日の1時間ごと（見に来た端末の数。かっこの中は、見ていたおおよその分数の合計）">
        {hours.length === 0 ? (
          <Empty>今日の記録は、まだありません（記録は、この機能を入れたあとの分からです）</Empty>
        ) : (
          <Table head={["時間帯", ...SCREENS.map((s) => SCREEN_LABEL[s])]}>
            {hours.map((hour) => (
              <tr key={hour} className="border-t border-zinc-100">
                <Td strong>{hour}時台</Td>
                {SCREENS.map((s) => {
                  const c = cell(hour, s);
                  return (
                    <Td key={s}>
                      {c ? (
                        <>
                          {c.devices}台 <span className="text-xs text-zinc-400">（{beatsToMinutes(c.beats)}分）</span>
                        </>
                      ) : (
                        <span className="text-zinc-300">—</span>
                      )}
                    </Td>
                  );
                })}
              </tr>
            ))}
          </Table>
        )}
      </Card>

      {/* 日ごとの表は列が多いので、広めに取る */}
      <div className="grid gap-5 lg:grid-cols-[3fr_2fr]">
        <Card title="日ごと（直近7日）">
          {stats.days.length === 0 ? (
            <Empty>まだ記録がありません</Empty>
          ) : (
            <Table head={["日付", "見に来た端末", "部屋（開始まで）", "診断（のべ）", "Discord の人", "レスバ", "投票"]}>
              {stats.days.map((d) => (
                <tr key={d.day} className="border-t border-zinc-100">
                  <Td strong>{d.day.slice(5).replace("-", "/")}</Td>
                  <Td>{d.viewers > 0 ? `${d.viewers}台` : <span className="text-zinc-300">—</span>}</Td>
                  <Td>
                    {d.rooms} <span className="text-xs text-zinc-400">（{d.started}）</span>
                  </Td>
                  <Td>{d.joins}</Td>
                  <Td>{d.discordUsers}人</Td>
                  <Td>{d.battles}本</Td>
                  <Td>{d.votes}票</Td>
                </tr>
              ))}
            </Table>
          )}
          <p className="mt-2 text-xs text-zinc-500">「見に来た端末」は、この機能を入れたあとの分だけ数えています。</p>
        </Card>

        <Card title="よく遊んだ人（Discord でログインして診断した回数）">
          {stats.players.length === 0 ? (
            <Empty>まだいません</Empty>
          ) : (
            <ol>
              {stats.players.map((p, i) => (
                <li key={`${p.name}-${i}`} className="flex items-baseline justify-between gap-3 border-t border-zinc-100 py-1.5">
                  <span className="truncate">
                    <span className="mr-2 inline-block w-6 text-right text-xs text-zinc-400">{i + 1}</span>
                    {p.name}
                  </span>
                  <span className="shrink-0 font-bold">{p.plays}回</span>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>
    </>
  );
}

// ===== 小さな部品 =====

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border-2 border-zinc-200 bg-white p-5">
      <h2 className="mb-3 text-base font-black">{title}</h2>
      {children}
    </section>
  );
}

function BigNumber({ label, value, unit, strong = false }: { label: string; value: number; unit: string; strong?: boolean }) {
  return (
    <div className={`rounded-2xl border-2 p-4 ${strong ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-200 bg-white"}`}>
      <p className={`text-xs font-bold ${strong ? "text-zinc-300" : "text-zinc-500"}`}>{label}</p>
      <p className="mt-1 text-4xl font-black tabular-nums">
        {value}
        <span className="ml-1 text-base font-bold">{unit}</span>
      </p>
    </div>
  );
}

/** 上限までの埋まり具合。9割を超えたら赤くする */
function Meter({ label, value, cap, unit, fullNote }: { label: string; value: number; cap: number; unit: string; fullNote: string }) {
  const ratio = cap > 0 ? Math.min(1, value / cap) : 0;
  const danger = ratio >= 0.9;
  return (
    <div className="mb-4 last:mb-0">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm text-zinc-600">{label}</p>
        <p className={`shrink-0 font-black tabular-nums ${danger ? "text-red-600" : ""}`}>
          {value} / {cap} {unit}
        </p>
      </div>
      <div className="mt-1 h-3 overflow-hidden rounded-full bg-zinc-100">
        <div className={`h-full rounded-full ${danger ? "bg-red-500" : "bg-sky-500"}`} style={{ width: `${ratio * 100}%` }} />
      </div>
      {danger && <p className="mt-1 text-xs font-bold text-red-600">{value >= cap ? fullNote : "もうすぐ上限です。"}</p>}
    </div>
  );
}

function Table({ head, children }: { head: string[]; children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr>
            {head.map((h) => (
              <th key={h} className="px-2 py-1.5 text-xs font-bold whitespace-nowrap text-zinc-500">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

function Td({ children, strong = false }: { children: React.ReactNode; strong?: boolean }) {
  return <td className={`px-2 py-1.5 whitespace-nowrap tabular-nums ${strong ? "font-bold" : ""}`}>{children}</td>;
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="py-3 text-sm text-zinc-500">{children}</p>;
}
