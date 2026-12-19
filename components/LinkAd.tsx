// このファイルは何をするか：
// 「AIの掲示板」画面（/thread）に出す広告の部品。
//   LinkAdCard … 会社のサイトへのリンクの広告。押すと、そのサイトが新しいタブで開く
//   AdCard     … 広告1つ分を、種類（動画／リンク）に合わせて VideoAdCard か LinkAdCard で出す
// 広告のデータは data/ads.ts にある。

import { VideoAdCard } from "@/components/VideoAd";
import type { AnyAd, LinkAd } from "@/data/ads";

/** 横長の画像か（ロゴの文字が小さくならないように、横長なら広告の上に横いっぱいに出す） */
const isWide = (image: NonNullable<LinkAd["image"]>) => image.width / image.height > 1.6;

/** public/ に置いた画像。小さい画像なので、Next.js の画像の仕組み（next/image）は使わず、そのまま表示する */
function AdImage({ ad, className }: { ad: LinkAd & { image: NonNullable<LinkAd["image"]> }; className: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={ad.image.src} width={ad.image.width} height={ad.image.height} alt={ad.sponsor} className={className} />
  );
}

/** 会社のサイトへのリンクの広告 */
export function LinkAdCard({ ad }: { ad: LinkAd }) {
  const wide = ad.image && isWide(ad.image);
  return (
    // rel="sponsored" … 広告のリンクだと検索エンジンに伝える / noopener noreferrer … 開いた先のサイトから、この画面を操作させない
    <a
      href={ad.url}
      target="_blank"
      rel="sponsored noopener noreferrer"
      className="block space-y-2 border border-zinc-400 bg-white p-3 transition duration-500 starting:opacity-0 active:bg-zinc-100"
    >
      <div className="flex items-center justify-between text-xs text-zinc-500">
        <span className="rounded-sm bg-zinc-500 px-1 text-[10px] leading-4 font-bold text-white">PR</span>
        <span>{ad.sponsor}</span>
      </div>
      {/* 横長の画像は、上に横いっぱいに出す */}
      {wide && <AdImage ad={{ ...ad, image: ad.image! }} className="mx-auto h-auto w-full max-w-64" />}
      <div className="flex items-center gap-3">
        {ad.image ? (
          !wide && <AdImage ad={{ ...ad, image: ad.image }} className="h-auto w-24 shrink-0" />
        ) : (
          // 画像が無い広告は、会社の名前を四角の中に出す
          <span className="flex size-24 shrink-0 items-center justify-center bg-zinc-100 p-2 text-center text-xs leading-snug font-bold text-zinc-700">
            {ad.sponsor}
          </span>
        )}
        <div className="space-y-1">
          <p className="leading-snug font-bold">{ad.headline}</p>
          <p className="text-xs leading-relaxed text-zinc-700">{ad.body}</p>
        </div>
      </div>
      <p className="rounded-sm bg-orange-500 py-1.5 text-center text-sm font-bold text-white">詳しく見る ▶</p>
    </a>
  );
}

/** 広告1つ分を、種類に合わせて出す */
export function AdCard({ item }: { item: AnyAd }) {
  return item.kind === "video" ? <VideoAdCard ad={item.ad} /> : <LinkAdCard ad={item.ad} />;
}
