// このファイルは何をするか：
// 画面（ブラウザ側）から「Discord ログイン」を使うための関数を置く。中身は /api/auth を呼んでいるだけ。
//
// 使い方（ログインしている人の名前とアイコンを使いたいとき）:
//   import { fetchMe } from "@/lib/authClient";
//
//   const me = await fetchMe();
//   if (me.user) {
//     me.user.name     // Discord の表示名
//     me.user.iconUrl  // アイコン画像の URL（<img src={...}> で表示できる）
//   }
//
// me.enabled が false のときは、ログインの仕組みが動いていない（ふだんの開発など）。
// そのときは me.user も null なので、今まで通り名前を入力してもらう。

/** ログインしている人の情報 */
export type Me = {
  enabled: boolean; // ログインの仕組みが有効か
  user: { name: string; iconUrl: string } | null; // ログインしていなければ null
};

/** いまログインしている人を調べる。通信に失敗したら「ログインなし」として扱う */
export async function fetchMe(): Promise<Me> {
  try {
    const res = await fetch("/api/auth/me", { cache: "no-store" });
    if (!res.ok) return { enabled: false, user: null };
    return (await res.json()) as Me;
  } catch {
    return { enabled: false, user: null };
  }
}

/**
 * Discord のログイン画面の URL を用意する。next には、ログインのあとに戻る先（"/" で始まるパス）を渡す。
 * 返ってきた URL は、ボタン（<a href={url}>）にして、指で押してもらう。
 * スマホでは、押して進むと Discord のアプリが開く（自動で移動させると、ブラウザの中で開いてパスワードを聞かれる）。
 */
export async function prepareLogin(next: string): Promise<string> {
  const res = await fetch(`/api/auth/discord/login?format=json&next=${encodeURIComponent(next)}`, { cache: "no-store" });
  if (!res.ok) throw new Error("ログインの準備ができませんでした。もう一度試してください。");
  return ((await res.json()) as { url: string }).url;
}
