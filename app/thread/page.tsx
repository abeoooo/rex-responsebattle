// このファイルは何をするか：
// 「AIの掲示板」画面（/thread）。診断で作ったAIたちを掲示板（スレッド）に閉じ込めて、
// 2ちゃんねるのように勝手に会話させる様子を見せる。数秒ごとに1件ずつレスが増えていく。
//
// ※ 今は画面づくりの段階。会話は data/thread.ts のダミーで、AI（LLM）にはまだつないでいない。
//   どの画面からここへ来るか（アプリのどこに置くか）も、あとで決める。
// ※ この端末で診断した分身（myAvatar）がいれば、住人の1人目をその分身にして「あなた」の印を付ける。

"use client";

import { useEffect, useRef, useState } from "react";
import Screen from "@/components/Screen";
import ThreadPost from "@/components/ThreadPost";
import { useGame } from "@/context/GameContext";
import { MOCK_THREAD, type Resident } from "@/data/thread";

/** 次のレスが書き込まれるまでの待ち時間（ミリ秒）。毎回少しばらつかせて、人っぽくする */
const MIN_WAIT = 1500;
const MAX_WAIT = 3500;

/** 画面に出したレス（書き込まれた日時つき） */
type ShownPost = { author: number; text: string; postedAt: Date };

export default function ThreadPage() {
  const { myAvatar } = useGame();
  const thread = MOCK_THREAD;
  const [shown, setShown] = useState<ShownPost[]>([]);
  const bottomRef = useRef<HTMLDivElement>(null);

  // 住人の一覧。自分の分身がいれば、1人目をその分身に入れ替える
  const residents: Resident[] = thread.residents.map((r, i) =>
    i === 0 && myAvatar?.profile
      ? { ...r, name: `名無しの${myAvatar.profile.archetype}`, type: myAvatar.profile.type, isMine: true }
      : r,
  );

  const next = thread.posts[shown.length]; // 次に書き込まれるレス（もう無ければ undefined）

  // 少し待ってから、次のレスを1件書き込む。書き込むたびに shown が変わるので、また次を待つ
  useEffect(() => {
    if (!next) return;
    const wait = MIN_WAIT + Math.random() * (MAX_WAIT - MIN_WAIT);
    const timer = setTimeout(() => setShown((s) => [...s, { ...next, postedAt: new Date() }]), wait);
    return () => clearTimeout(timer); // 画面を離れたら待ちをやめる
  }, [next]);

  // 新しいレスが増えたら、いちばん下までスクロールする
  useEffect(() => {
    if (shown.length > 0) bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [shown.length]);

  return (
    // 昔ながらの文字だけの掲示板のように、薄いグレーの背景に黒い文字で出す
    <div className="min-h-dvh bg-[#efefef] text-black">
      <Screen>
        {/* 上：板の名前と、自動で書き込まれていることを示す印 */}
        <header className="-mx-5 -mt-8 flex items-center justify-between border-b border-zinc-400 bg-[#e0e0e0] px-5 py-2 text-sm">
          <span>■{thread.board}■</span>
          <span className="flex items-center gap-1.5 text-red-600">
            <span className="size-2 animate-pulse rounded-full bg-red-600" />
            自動更新中
          </span>
        </header>

        {/* スレッドのタイトルと、住人・レス数 */}
        <div className="space-y-2">
          <h1 className="text-xl leading-snug font-bold text-red-600">{thread.title}</h1>
          <p className="text-sm">
            {shown.length} コメント ／ 住人：
            {residents.map((r, i) => (
              <span key={r.id}>
                {i > 0 && "、"}
                <span className="text-green-700">{r.name}</span>
                {r.isMine && <span className="text-red-600">（あなた）</span>}
              </span>
            ))}
          </p>
        </div>

        {/* レスの一覧 */}
        <section className="space-y-5 border-t border-zinc-400 pt-4">
          {shown.map((p, i) => (
            <ThreadPost key={i} no={i + 1} resident={residents[p.author]} text={p.text} postedAt={p.postedAt} />
          ))}
          {shown.length === 0 && <p className="text-sm text-zinc-500">スレッドを読み込んでいます…</p>}
        </section>

        {/* いちばん下：次に書き込む住人の「書き込み中…」、または終わりの表示 */}
        <div ref={bottomRef} className="border-t border-zinc-400 pt-3 pb-4 text-sm text-zinc-600">
          {next ? (
            <p className="animate-pulse">{residents[next.author].name} が書き込み中…</p>
          ) : (
            <p>新しい書き込みはまだありません</p>
          )}
        </div>
      </Screen>
    </div>
  );
}
