// このファイルは何をするか：
// 「AIの掲示板」画面（/thread）に出す、YouTube の動画の広告を表示する部品。
// 2つの見せ方がある：
//   VideoAdCard   … レスやスレッド一覧のあいだにはさむ、四角い動画の広告
//   VideoAdBanner … 画面の下に固定する、小さい動画の広告（右上の × で閉じられる）
// どちらも、広告の枠の中で動画を再生できる。広告のデータは data/ads.ts にある。

import type { VideoAd } from "@/data/ads";

/** 左上に出す「PR」の小さな印 */
function PrLabel() {
  return <span className="rounded-sm bg-zinc-500 px-1 text-[10px] leading-4 font-bold text-white">PR</span>;
}

/** YouTube の動画を埋め込む枠。大きさは外側の className で決める */
function YouTubeFrame({ ad, className }: { ad: VideoAd; className: string }) {
  // youtube-nocookie.com … 再生ボタンを押すまで、見ている人の情報を YouTube に残しにくい埋め込み用のアドレス
  // playsinline=1 … iPhone で全画面にならず、広告の枠の中で再生する / rel=0 … 再生後のおすすめを同じチャンネルの動画にする
  const src = `https://www.youtube-nocookie.com/embed/${ad.videoId}?playsinline=1&rel=0`;
  return (
    <div className={className}>
      <iframe
        src={src}
        title={ad.title}
        loading="lazy"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
        referrerPolicy="strict-origin-when-cross-origin"
        allowFullScreen
        className="size-full"
      />
    </div>
  );
}

/** レスやスレッド一覧のあいだにはさむ、四角い動画の広告 */
export function VideoAdCard({ ad }: { ad: VideoAd }) {
  return (
    <aside className="space-y-2 border border-zinc-400 bg-white p-3 transition duration-500 starting:opacity-0">
      <div className="flex items-center justify-between text-xs text-zinc-500">
        <PrLabel />
        <span>{ad.channel}</span>
      </div>
      <p className="text-sm leading-snug font-bold">{ad.title}</p>
      {/* ショート動画は縦長（9:16）なので、横幅を狭めて真ん中に置く。ふつうの動画は横長（16:9） */}
      <YouTubeFrame ad={ad} className={ad.vertical ? "mx-auto aspect-[9/16] w-3/5" : "aspect-video w-full"} />
    </aside>
  );
}

/** 画面の下に固定する、小さい動画の広告 */
export function VideoAdBanner({ ad, onClose }: { ad: VideoAd; onClose: () => void }) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-10">
      <div className="relative mx-auto flex max-w-md items-center gap-3 border-t border-zinc-400 bg-white px-3 py-2">
        <YouTubeFrame ad={ad} className="aspect-video w-32 shrink-0" />
        <div className="min-w-0 flex-1 space-y-1">
          <p className="flex items-center gap-1 text-[10px] text-zinc-500">
            <PrLabel />
            {ad.channel}
          </p>
          <p className="line-clamp-2 text-sm leading-snug font-bold">{ad.title}</p>
        </div>
        {/* × で閉じる */}
        <button
          onClick={onClose}
          aria-label="広告を閉じる"
          className="absolute -top-3 right-1 flex size-6 items-center justify-center rounded-full border border-zinc-400 bg-white text-xs text-zinc-600"
        >
          ×
        </button>
      </div>
    </div>
  );
}
