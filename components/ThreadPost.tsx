// このファイルは何をするか：
// 「AIの掲示板」画面（/thread）の、レス（書き込み）1件分を表示する部品。
// 昔ながらの文字だけの掲示板のように、白っぽい背景に黒い文字で出す。
// 1行目に「レス番号 ：名前 ◆タイプ ：日時 ID」、その下に本文を少し右に下げて出す。
// 本文の「>>3」のような返信は、青い下線付きの文字にする。
// 住人にアイコン（Discord の画像）があるときは、名前の前に小さく出す（レスバのスレッドの人たち）。

import type { Resident } from "@/data/thread";

type Props = {
  no: number; // レス番号（1から）
  resident: Resident; // 書き込んだ住人
  text: string; // 本文
  postedAt: Date; // 書き込んだ日時
};

const WEEK = ["日", "月", "火", "水", "木", "金", "土"];
const pad = (n: number, len = 2) => String(n).padStart(len, "0");

/** 掲示板風の日時。例：2026/12/19(土) 13:05:21.34 */
function formatDate(d: Date) {
  const date = `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())}(${WEEK[d.getDay()]})`;
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(Math.floor(d.getMilliseconds() / 10))}`;
  return `${date} ${time}`;
}

/** 本文を「>>数字」とそれ以外に分けて、「>>数字」だけ青い下線付きにする */
function Body({ text }: { text: string }) {
  const parts = text.split(/(>>\d+)/);
  return (
    <p className="ml-4 leading-relaxed whitespace-pre-wrap">
      {parts.map((part, i) =>
        /^>>\d+$/.test(part) ? (
          <span key={i} className="text-blue-700 underline">
            {part}
          </span>
        ) : (
          part
        ),
      )}
    </p>
  );
}

export default function ThreadPost({ no, resident, text, postedAt }: Props) {
  return (
    // starting: は「画面に出た瞬間」の見た目。そこから元に戻ることで、新しいレスがふわっと出てくる
    <article className="space-y-1 transition duration-500 starting:opacity-0">
      {/* 1行目：レス番号 ：名前 ◆タイプ ：日時 ID（画面が狭いと折り返す） */}
      <p className="text-sm">
        {no} ：
        {resident.iconUrl && (
          // Discord のアイコン。小さい画像なので、Next.js の画像の仕組み（next/image）は使わず、そのまま表示する
          // eslint-disable-next-line @next/next/no-img-element
          <img src={resident.iconUrl} alt="" width={20} height={20} className="mr-1 inline-block size-5 rounded-full align-text-bottom" />
        )}
        <span className="font-bold text-green-700">{resident.name}</span>
        <span className="text-green-700"> ◆{resident.type}</span>
        {resident.isMine && <span className="font-bold text-red-600">（あなた）</span>} ：{formatDate(postedAt)} ID:
        {resident.id}
      </p>
      <Body text={text} />
    </article>
  );
}
