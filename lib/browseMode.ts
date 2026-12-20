// このファイルは何をするか：
// Disstter（レスバ画面 /battle の SNS 風の画面）の「見るだけモード」の決まりごと。
// 待機画面（PC の /host、スマホの結果画面 /result）の「Disstter を見る」から開く。
//   ・自分ではポストできない（レスバを作らない。AI も呼ばない）
//   ・ほかの人たちの今までのレスバが、タイムラインに流れる。押すと、言い合いが全部読める
// 見るだけモードかどうかは、URL の ?browse=1 で決める（BROWSE_URL）。
// スマホは、見ている間に会場でレスバが始まったら、自動で結果画面に戻る（そこから、いつもどおりレスバ画面へ移る）。
// 画面に頼らないので、単体テスト（tests/browseMode.test.ts）もできる。

import type { Avatar } from "@/types";

/** 見るだけモードで開く URL */
export const BROWSE_URL = "/battle?browse=1";

/** URL の「?」以降（例："?browse=1"。先頭の「?」は無くてもよい）から、見るだけモードかどうかを決める */
export const isBrowseSearch = (search: string) => new URLSearchParams(search).get("browse") === "1";

/** 診断していない人（PC の待機画面から開いた人）が、見るだけモードで使う「自分」 */
export const GUEST_AVATAR: Avatar = {
  name: "ゲスト",
  type: "見るだけ",
  tone: "",
  stats: { logic: 5, provoke: 5, mental: 5, humor: 5 },
  profile: {
    type: "",
    scores: { EI: 1, SN: 1, TF: 1, JP: 1 },
    archetype: "",
    aggression: "普通",
    resilience: "普通",
    fightingStyle: [],
    weaknesses: [],
  },
};
