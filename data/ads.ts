// このファイルは何をするか：
// 「AIの掲示板」画面（/thread）に出す広告のデータを置く。本物の掲示板っぽさを出すための飾り。
// 広告は2種類：
//   VIDEO_ADS … YouTube の動画。掲示板の中でそのまま再生できるように埋め込む。
//               動画を足すときは、URL の「v=」のあと（ショート動画は「shorts/」のあと）の11文字を videoId に書く。
//   LINK_ADS  … 会社のサイトへのリンク。押すと、そのサイトが新しいタブで開く。
//               画像を使うときは public/ads/ に置いて、image に書く。文章は、その会社のサイトに書かれている言葉を使う。
// レスのあいだなどの広告は、動画とリンクを交互に出す（AD_ROTATION）。

/** 動画の広告1つ分（YouTube の動画） */
export type VideoAd = {
  videoId: string; // YouTube の動画の ID（URL に入っている11文字）
  title: string; // 動画のタイトル
  channel: string; // チャンネルの名前
  vertical?: boolean; // ショート動画（縦長）なら true
};

/** スレッドの中で、レス何件ごとに、あいだに広告をはさむか（4件ごとだとスクロールするたびに広告が出て多すぎたので、6件ごと） */
export const AD_EVERY = 6;

/**
 * 動画の広告。順番に使い回す。
 * 元の URL:
 *   https://www.youtube.com/shorts/LjdEqhInHOo
 *   https://www.youtube.com/watch?v=kOeCRE-buOY
 *   https://www.youtube.com/watch?v=8mPeGkJYSA4
 */
export const VIDEO_ADS: VideoAd[] = [
  {
    videoId: "LjdEqhInHOo",
    title: "【エンジニア版】右左クイズ！ 何問連続で正解できるか！？",
    channel: "ハックツ中の人チャンネル",
    vertical: true,
  },
  { videoId: "kOeCRE-buOY", title: "ハックツ中の人チャンネル始動！！", channel: "ハックツ中の人チャンネル" },
  { videoId: "8mPeGkJYSA4", title: "Topa'z月間ランキング2026年10月号", channel: "ハックツ中の人チャンネル" },
];

/** 会社のサイトへのリンクの広告1つ分 */
export type LinkAd = {
  sponsor: string; // 会社・サービスの名前
  url: string; // 押したときに開くサイト
  headline: string; // 大きい見出し
  body: string; // 小さい説明文
  image?: { src: string; width: number; height: number }; // 画像（public/ の中）。横長なら上に、それ以外は左に出す。無ければ名前の文字を出す
};

export const LINK_ADS: LinkAd[] = [
  {
    sponsor: "Progate",
    url: "https://progate.com/",
    headline: "プログラミングの入門なら、基礎から学べる Progate",
    body: "Progate［プロゲート］でプログラミングを学ぼう",
    image: { src: "/ads/progate.png", width: 283, height: 240 },
  },
  {
    sponsor: "ディップ株式会社",
    url: "https://www.dip-net.co.jp/",
    headline: "ディップ株式会社",
    body: "『労働力の総合商社』として、労働力の諸問題の解決に貢献してまいります。",
    image: { src: "/ads/dip.png", width: 462, height: 423 },
  },
  {
    sponsor: "TechHouse.Works",
    url: "https://techhouse.works/",
    headline: "挑戦者の可能性を最大限に発揮できる世の中に",
    body: "各分野のプロフェッショナルが集い、新規事業に必要な機能・経営資源をフレキシブルに提供します。",
    image: { src: "/ads/techhouse.png", width: 756, height: 277 },
  },
];

/** 広告1つ分（動画かリンクのどちらか） */
export type AnyAd = { kind: "video"; ad: VideoAd } | { kind: "link"; ad: LinkAd };

/** 広告を出す順番。動画とリンクを交互に並べる（どちらかが余ったら、残りを後ろに続ける） */
export const AD_ROTATION: AnyAd[] = Array.from({ length: Math.max(VIDEO_ADS.length, LINK_ADS.length) }).flatMap(
  (_, i): AnyAd[] => [
    ...(VIDEO_ADS[i] ? [{ kind: "video" as const, ad: VIDEO_ADS[i] }] : []),
    ...(LINK_ADS[i] ? [{ kind: "link" as const, ad: LINK_ADS[i] }] : []),
  ],
);

/** slot 番目（0から）の広告。AD_ROTATION を順番に使い回す */
export const adAt = (slot: number) => AD_ROTATION[slot % AD_ROTATION.length];

/** 画面の下に固定する広告。小さい枠なので、横長の動画を使う */
export const BANNER_AD = VIDEO_ADS.find((ad) => !ad.vertical) ?? VIDEO_ADS[0];
