// このファイルは何をするか：
// コミュニティーノート風の要約カード（バトル画面で、レスバの最後の発言の後に出す）。
// 見た目は X（旧Twitter）のコミュニティノートに合わせる（白地・黒の文字・うすい灰色の枠・太字の見出し）。
//   上に「背景情報を追加しました」の見出し、中に本文（要約）、下に評価。
// 「評価する」を押すと、別の画面は開かず、同じカードの下の部分が「はい／少し／いいえ」の選択に変わる（その場で変形する）。
// 本文は、API（app/api/battle/route.ts）が AI で作ったレスバの要約（200〜300字・lib/summary.ts）。
// AI が作れなかったときは、発言データから作る要約（dataSummary）を出す。
// 評価は、この画面の中だけで覚えて、ほかの人には送らない。

"use client";

import { useEffect, useState } from "react";
import { dataSummary } from "@/lib/summary";
import type { Battle } from "@/types";

/** 最後のレスが出てから、コミュニティーノートを出すまでの時間（ミリ秒）。バトル画面の投票の欄も、これに合わせて出す */
export const SHOW_DELAY_MS = 5000;

type Vote = "はい" | "少し" | "いいえ";

const VOTES: Vote[] = ["はい", "少し", "いいえ"];

/** 要約を、真ん中あたりで2段落に分ける（改行が多すぎないように、段落は多くても2つ） */
function toParagraphs(text: string): string[] {
  const sentences = text.split(/(?<=。)/).filter((s) => s.trim() !== "");
  if (sentences.length <= 3) return [sentences.join("")];
  const half = Math.ceil(sentences.length / 2);
  return [sentences.slice(0, half).join(""), sentences.slice(half).join("")];
}

export default function CommunityNote({ battle }: { battle: Battle }) {
  const [rating, setRating] = useState(false); // 評価の選択を開いているか（「評価する」を押したあと）
  const [vote, setVote] = useState<Vote | null>(null); // この画面での評価
  const [shown, setShown] = useState(false); // 5秒たったら出す
  const summary = battle.summary ?? dataSummary(battle);

  // このカードが出た（＝最後のレスが出た）あと、5秒待ってから表示する
  useEffect(() => {
    const timer = setTimeout(() => setShown(true), SHOW_DELAY_MS);
    return () => clearTimeout(timer);
  }, []);

  if (!shown) return null;

  return (
    <section className="mt-4 overflow-hidden rounded-2xl border border-[#cfd9de] bg-white font-sans text-[#0f1419]">
      <div className="flex items-center gap-2 bg-[#eff3f4] px-4 py-2.5">
        <span className="flex h-5 w-5 shrink-0 items-center justify-center text-sm text-[#1d9bf0]">👥</span>
        <p className="text-[14px] font-bold leading-snug">閲覧したユーザーが他のユーザーにとって役立つと思う背景情報を追加しました</p>
      </div>

      <div className="flex flex-col gap-3 px-4 pt-3 pb-3 text-[15px] leading-[1.6] text-[#0f1419]">
        {toParagraphs(summary).map((p, i) => (
          <p key={i}>{p}</p>
        ))}
      </div>

      {/* 下の部分：「評価する」→ 押すと、同じ場所で「はい／少し／いいえ」に変わる */}
      {!rating ? (
        <div className="flex items-center justify-between gap-3 px-4 pt-1 pb-3">
          <span className="text-[14px] text-[#536471]">役に立ちましたか？</span>
          <button
            onClick={() => setRating(true)}
            className="shrink-0 rounded-full border border-[#cfd9de] px-4 py-1 text-[14px] font-bold text-[#0f1419] active:bg-[#eff3f4]"
          >
            評価する
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-2 px-4 pt-1 pb-3">
          {vote === null ? (
            <>
              <p className="text-[14px] font-bold">このノートは役に立ちましたか？</p>
              <div className="flex gap-2">
                {VOTES.map((v) => (
                  <button
                    key={v}
                    onClick={() => setVote(v)}
                    className="flex-1 rounded-full border border-[#cfd9de] py-1.5 text-[14px] font-bold text-[#0f1419] active:bg-[#eff3f4]"
                  >
                    {v}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <p className="text-[14px] text-[#536471]">
              あなたの評価：<span className="font-bold text-[#1d9bf0]">{vote}</span>（この画面だけの評価です）
            </p>
          )}
        </div>
      )}

      <p className="border-t border-[#eff3f4] px-4 py-2 text-[12px] text-[#536471]">背景情報は、このレスバの発言をもとに作られた要約です。</p>
    </section>
  );
}
