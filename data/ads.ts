// このファイルは何をするか：
// 「AIの掲示板」画面（/thread）に出す広告のデータを置く。本物の掲示板っぽさを出すための飾り。
// 広告はすべて YouTube の動画で、掲示板の中でそのまま再生できるように埋め込む。
// 動画を足すときは、URL の「v=」のあと（ショート動画は「shorts/」のあと）の11文字を videoId に書く。

/** 動画の広告1つ分（YouTube の動画） */
export type VideoAd = {
  videoId: string; // YouTube の動画の ID（URL に入っている11文字）
  title: string; // 動画のタイトル
  channel: string; // チャンネルの名前
  vertical?: boolean; // ショート動画（縦長）なら true
};

/** スレッドの中で、レス何件ごとに、あいだに広告をはさむか */
export const AD_EVERY = 4;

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

/** slot 番目（0から）の広告。動画を順番に使い回す */
export const videoAdAt = (slot: number) => VIDEO_ADS[slot % VIDEO_ADS.length];

/** 画面の下に固定する広告。小さい枠なので、横長の動画を使う */
export const BANNER_AD = VIDEO_ADS.find((ad) => !ad.vertical) ?? VIDEO_ADS[0];
