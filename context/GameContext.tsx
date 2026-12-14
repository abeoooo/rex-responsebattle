// このファイルは何をするか：
// 2人分の分身（avatars）とバトル結果（battle）を、画面をまたいで覚えておく「共有の箱」。
// どの画面からでも useGame() で読み書きできる。
// ページを再読み込みしても消えないように sessionStorage にも保存している。
//
// 使い方（各画面で）:
//   const { avatars, setAvatars, battle, setBattle, reset } = useGame();

"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Avatar, Battle } from "@/types";

type GameState = {
  avatars: [Avatar, Avatar] | null; // 診断が終わるまでは null
  battle: Battle | null; // バトルが終わるまでは null
};

type GameContextValue = GameState & {
  loaded: boolean; // sessionStorage からの読み込みが終わったか
  setAvatars: (avatars: [Avatar, Avatar] | null) => void;
  setBattle: (battle: Battle | null) => void;
  reset: () => void; // 最初からやり直す
};

const STORAGE_KEY = "rex-game-state";
const GameContext = createContext<GameContextValue | null>(null);

export function GameProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<GameState>({ avatars: null, battle: null });
  const [loaded, setLoaded] = useState(false);

  // 最初の1回だけ sessionStorage から復元
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(STORAGE_KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- 保存データの復元は初回マウント時にしかできない
      if (saved) setState(JSON.parse(saved));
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
    setAvatars: (avatars) => setState((s) => ({ ...s, avatars })),
    setBattle: (battle) => setState((s) => ({ ...s, battle })),
    reset: () => setState({ avatars: null, battle: null }),
  };

  return <GameContext.Provider value={value}>{children}</GameContext.Provider>;
}

export function useGame() {
  const ctx = useContext(GameContext);
  if (!ctx) throw new Error("useGame は GameProvider の中で使ってください");
  return ctx;
}
