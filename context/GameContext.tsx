// このファイルは何をするか：
// 自分の分身（myAvatar）、バトルする分身（avatars。2〜4体）、バトル結果（battle）を、
// 画面をまたいで覚えておく「共有の箱」。
// どの画面からでも useGame() で読み書きできる。
// ページを再読み込みしても消えないように sessionStorage にも保存している。
//
// 使い方（各画面で）:
//   const { myAvatar, setMyAvatar, avatars, setAvatars, battle, setBattle, reset } = useGame();
//
// 診断は1人1台のスマホでやるので、診断の結果は myAvatar に入る（このスマホの持ち主の分身）。
// avatars は「バトルする分身」。PC の待機画面で開始したときに、部屋の参加者から入る（2体なら1対1、3〜4体なら乱戦）。

"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Avatar, Battle } from "@/types";

type GameState = {
  myAvatar: Avatar | null; // 自分の分身。診断が終わるまでは null
  avatars: Avatar[] | null; // バトルする分身（2〜4体）。そろうまでは null
  opening: string | null; // 自分が打つ最初のつぶやき（1レス目）。打つまでは null
  battle: Battle | null; // バトルが終わるまでは null
};

type GameContextValue = GameState & {
  loaded: boolean; // sessionStorage からの読み込みが終わったか
  setMyAvatar: (myAvatar: Avatar | null) => void;
  setAvatars: (avatars: Avatar[] | null) => void;
  setOpening: (opening: string | null) => void;
  setBattle: (battle: Battle | null) => void;
  reset: () => void; // 最初からやり直す
};

const STORAGE_KEY = "rex-game-state";
const EMPTY_STATE: GameState = { myAvatar: null, avatars: null, opening: null, battle: null };
const GameContext = createContext<GameContextValue | null>(null);

export function GameProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<GameState>(EMPTY_STATE);
  const [loaded, setLoaded] = useState(false);

  // 最初の1回だけ sessionStorage から復元
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(STORAGE_KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- 保存データの復元は初回マウント時にしかできない
      if (saved) setState({ ...EMPTY_STATE, ...JSON.parse(saved) }); // 古い保存データに無い項目は空にしておく
    } catch {
      // 壊れていたら無視
    }
    setLoaded(true);
  }, []);

  // 変わるたびに保存
  useEffect(() => {
    if (loaded) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }, [state, loaded]);

  const value: GameContextValue = {
    ...state,
    loaded,
    setMyAvatar: (myAvatar) => setState((s) => ({ ...s, myAvatar })),
    setAvatars: (avatars) => setState((s) => ({ ...s, avatars })),
    setOpening: (opening) => setState((s) => ({ ...s, opening })),
    setBattle: (battle) => setState((s) => ({ ...s, battle })),
    reset: () => setState(EMPTY_STATE),
  };

  return <GameContext.Provider value={value}>{children}</GameContext.Provider>;
}

export function useGame() {
  const ctx = useContext(GameContext);
  if (!ctx) throw new Error("useGame は GameProvider の中で使ってください");
  return ctx;
}
