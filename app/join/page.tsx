// このファイルは何をするか：
// スマホの入口（/join?room=部屋コード）。PC の待機画面の QR コードを読むと、ここが開く。
// 部屋に入れるかを確かめて、部屋コードを覚えてから、トップ画面（/）へ進む。
// Discord ログインが有効なときは、その前に「Discord でログイン」のボタンを出す（ログインが済んだら、ここに戻ってくる）。
// スマホでは、ボタンを押すと Discord のアプリの「認証」画面が開く（lib/discordAppLink.ts）。パスワードの入力は要らない。
// 入れないとき（部屋がない・満員・もう始まっている）は、理由を表示する。
//
// ※ レスバ（口論バトル）のことは内緒なので、画面に出す文言に「分身」「レスバ」「バトル」などを入れないこと。

"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Screen from "@/components/Screen";
import { fetchMe, prepareLogin } from "@/lib/authClient";
import { discordAppLink } from "@/lib/discordAppLink";
import { announceDiagnosing, fetchRoom, setJoinedRoomCode } from "@/lib/roomClient";

export default function JoinPage() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  // 入っていれば「Discord でログイン」のボタンを出す。
  //   web … ブラウザでログインするリンク / app … Discord のアプリを開くリンク（スマホだけ。PC では null）
  const [login, setLogin] = useState<{ web: string; app: string | null; roomCode: string } | null>(null);
  const [loginFailed, setLoginFailed] = useState(false); // さっきのログインが失敗して戻ってきた
  const checked = useRef(false);

  useEffect(() => {
    if (checked.current) return;
    checked.current = true; // 二重に確かめないようにする

    const check = async () => {
      setJoinedRoomCode(null); // 前に入った部屋を覚えたままにしない（入れなかったときに古い部屋へ送らないため）
      const query = new URLSearchParams(window.location.search);
      const failed = query.get("login") === "failed";
      const code = query.get("room");
      if (query.get("login") === "expired") {
        // Discord の「診断へ進む」リンクが古かった（10分で切れる）
        setError("リンクの期限が切れました。Discord の「診断を始める」ボタンを、もう一度押してください。");
        return;
      }
      if (!code) {
        setError(
          failed
            ? "Discord のログインができませんでした。もう一度 QR コードを読み取ってください。"
            : "部屋コードがありません。PC の画面の QR コードを読み取ってください。",
        );
        return;
      }
      try {
        const room = await fetchRoom(code);
        if (room.status !== "waiting") {
          setError("この部屋は、もう締め切られました。");
        } else if (room.participants.length >= room.maxPlayers) {
          setError("この部屋は満員です。");
        } else {
          // Discord ログインが有効で、まだログインしていなければ、先にログインしてもらう。
          // 自動では移動させず、ボタンを押してもらう（ブラウザは、指で押したときしか、ほかのアプリを開かせてくれない）
          const me = await fetchMe();
          if (me.enabled && !me.user) {
            const web = await prepareLogin(`/join?room=${room.code}`);
            setLoginFailed(failed);
            setLogin({ web, app: discordAppLink(web, navigator.userAgent), roomCode: room.code });
            return;
          }
          setJoinedRoomCode(room.code);
          announceDiagnosing(room.code); // PC の待機画面に「診断中」と出す
          router.replace("/");
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : "エラーが発生しました");
      }
    };
    check();
  }, [router]);

  // Discord のアプリから、このタブに戻ってきたとき：もうログインできていたら、そのまま先へ進む
  // （ログインの続きは、別のタブで開くことがある。そのときは、そちらのタブで診断が始まっている）
  useEffect(() => {
    if (!login) return;
    const onVisible = async () => {
      if (document.visibilityState !== "visible") return;
      const me = await fetchMe();
      if (!me.user) return;
      setJoinedRoomCode(login.roomCode);
      announceDiagnosing(login.roomCode);
      router.replace("/");
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [login, router]);

  return (
    <div className="min-h-dvh bg-white text-zinc-900 dark:bg-black dark:text-white">
      <Screen>
        <div className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
          {error ? (
            <>
              <p className="text-5xl">🚪</p>
              <p className="text-lg font-bold">{error}</p>
              <p className="text-sm text-zinc-500 dark:text-zinc-400">PC の画面をもう一度確認してください。</p>
            </>
          ) : login ? (
            <>
              <p className="text-5xl">👋</p>
              <p className="text-2xl font-black">Discord でログイン</p>
              <p className="leading-relaxed text-zinc-600 dark:text-zinc-300">
                診断の結果に、名前とアイコンを表示します。
                <br />
                認証の画面に出てくる情報は、診断の参考にします。
              </p>
              {loginFailed && <p className="text-sm font-bold text-rose-600 dark:text-rose-300">ログインできませんでした。もう一度お試しください。</p>}
              {/* ふつうのリンクにしている。スマホでは Discord のアプリを開くリンク、PC ではブラウザのログイン画面のリンク */}
              <a href={login.app ?? login.web} className="mt-2 w-full rounded-full bg-zinc-900 py-4 font-bold text-white active:bg-zinc-700 dark:bg-white dark:text-black dark:active:bg-zinc-300">
                Discord でログインする
              </a>
              {login.app ? (
                <>
                  <p className="text-sm text-zinc-500">Discord のアプリが開きます。「認証」を押すと、診断に進みます。</p>
                  {/* アプリが入っていない・開かなかったとき用。ブラウザのログイン画面へ進む */}
                  <a href={login.web} className="text-sm text-zinc-500 dark:text-zinc-400 underline">
                    アプリが開かないときは、こちら（ブラウザでログイン）
                  </a>
                </>
              ) : (
                <p className="text-sm text-zinc-500">「認証」を押すと、診断に進みます。</p>
              )}
            </>
          ) : (
            <>
              <p className="animate-pulse text-5xl">🚪</p>
              <p className="font-bold">部屋に入っています…</p>
            </>
          )}
        </div>
      </Screen>
    </div>
  );
}
