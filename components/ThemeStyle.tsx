"use client";

// このファイルは何をするか：
// 白黒の切り替え（ダーク・ライト）の部品。
// 画面の色はクラス名で直接書いてあるため、白い背景にするときは、黒背景・白い文字・灰色の線を、
// 白背景・黒い文字・薄い線に置き換える CSS を入れている。
// 設定画面で選んだテーマ（auto / dark / light）を <html> の data-theme に書き込み、
// 画面全体（三点リーダーのメニューを含む）が同じテーマに合うようにしている。
//   auto  … 端末の設定がライトのときだけ白くする
//   light … 設定でライトを選んだとき、端末に関係なく白くする
//   dark  … 設定でダークを選んだとき、端末がライトでも黒いまま
// テーマは components/SettingsPanel.tsx（設定画面）で選ぶ。保存は lib/settings.ts。

import { useEffect } from "react";
import { useSettings } from "../lib/settings";

// 端末がライトで、設定が「自動」（ダークを選んでいない）のときに当たる範囲
const AUTO_LIGHT = 'html:not([data-theme="dark"])';
// 設定でライトを選んだときに当たる範囲
const EXPLICIT_LIGHT = 'html[data-theme="light"]';

// 白くするときの置き換えの規則。html の範囲（引数）の中の .theme-auto に効かせる
const LIGHT_RULES = (html: string) => {
  const scope = `${html} .theme-auto`;
  return `
  ${scope} { background-color: #ffffff !important; color: #0f1419 !important; }
  ${scope} [class*="bg-black"], ${scope} header, ${scope} nav { background-color: #ffffff !important; backdrop-filter: none !important; }
  ${scope} [class*="bg-[#080808]"], ${scope} [class*="bg-[#181818]"], ${scope} [class*="bg-[#202327]"] { background-color: #ffffff !important; }
  ${scope} [class*="bg-[#2f3336]"] { background-color: #cfd9de !important; }
  ${scope} [class*="bg-[#16181c]"] { background-color: #ffffff !important; }
  ${scope} [class*="text-[#e7e9ea]"], ${scope} [class*="text-zinc-100"] { color: #0f1419 !important; }
  ${scope} [class*="text-[#71767b]"], ${scope} [class*="text-zinc-"] { color: #536471 !important; }
  ${scope} [class*="border-[#2f3336]"] { border-color: #eff3f4 !important; }
  ${scope} [class*="border-zinc-800"] { border-color: #e5e7eb !important; }
`;
};

// 三点リーダーのメニュー（menu-auto）を白くする規則。画面の外側にあるため、別に指定する
const MENU_RULES = (html: string) => `
  ${html} .menu-auto { background-color: #ffffff !important; }
  ${html} .menu-auto button { color: #0f1419 !important; }
  ${html} .menu-auto button:active { background-color: #eff3f4 !important; }
`;

const CSS = `
@media (prefers-color-scheme: light) {
${LIGHT_RULES(AUTO_LIGHT)}
${MENU_RULES(AUTO_LIGHT)}
}
${LIGHT_RULES(EXPLICIT_LIGHT)}
${MENU_RULES(EXPLICIT_LIGHT)}
/* フォロー中のボタン（follow-on）：ダークでもライトでも同じ色（黒いボタンに白文字）。マウスを乗せても白文字のまま */
.follow-on { background-color: #0f1419; color: #ffffff; border-color: #0f1419; }
.follow-on:hover { color: #ffffff; }
`;

/** 白黒の切り替えの色を入れる（画面の中に1つ置く）。設定のテーマを <html> にも書き込む */
export default function ThemeStyle() {
  const settings = useSettings();

  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme;
  }, [settings.theme]);

  return <style>{CSS}</style>;
}
