// このファイルは何をするか：
// 設定画面の中身（テーマ：自動・ダーク・ライト、言語：日本語・英語）。
// 押すと、lib/settings.ts に保存されて、バトル画面全体にすぐ反映される。
// 「設定」の見出しと戻るボタンは、バトル画面の上の見出しが出す。

"use client";

import { tl, updateSettings, type Lang, type ThemeChoice } from "@/lib/settings";

const THEMES: { key: ThemeChoice; label: string }[] = [
  { key: "auto", label: "自動（端末に合わせる）" },
  { key: "dark", label: "ダーク" },
  { key: "light", label: "ライト" },
];

const LANGS: { key: Lang; label: string }[] = [
  { key: "ja", label: "日本語" },
  { key: "en", label: "English" },
];

export default function SettingsPanel({ lang, theme }: { lang: Lang; theme: ThemeChoice }) {
  const pill = (on: boolean) =>
    `rounded-full border px-4 py-2 text-[15px] font-bold ${on ? "border-[#1d9bf0] bg-[#1d9bf0] text-white" : "border-[#536471] text-[#e7e9ea] active:bg-[#181818]"}`;

  return (
    <div className="flex flex-col gap-6 px-4 py-5">
      <section className="flex flex-col gap-3">
        <p className="text-[15px] font-bold text-[#e7e9ea]">{tl(lang, "テーマ")}</p>
        <div className="flex flex-wrap gap-2">
          {THEMES.map((t) => (
            <button key={t.key} onClick={() => updateSettings({ theme: t.key })} className={pill(theme === t.key)}>
              {tl(lang, t.label)}
            </button>
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <p className="text-[15px] font-bold text-[#e7e9ea]">{tl(lang, "言語")}</p>
        <div className="flex flex-wrap gap-2">
          {LANGS.map((l) => (
            <button key={l.key} onClick={() => updateSettings({ lang: l.key })} className={pill(lang === l.key)}>
              {l.label}
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
