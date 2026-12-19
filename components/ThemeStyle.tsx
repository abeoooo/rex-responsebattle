// このファイルは何をするか：
// 白黒の切り替えを「端末の設定（ダークモード・ライトモード）」に合わせる部品。
// 画面の色はクラス名で直接書いてあるため、端末がライトモードのときだけ、
// 黒背景・白い文字・灰色の線を、白背景・黒い文字・薄い線に置き換える CSS を入れている。
// 画面の根っこに「theme-auto」のクラスをつければ、それで切り替わる（ボタンは無し）。

const LIGHT_CSS = `
@media (prefers-color-scheme: light) {
  .theme-auto { background-color: #ffffff !important; color: #0f1419 !important; }
  .theme-auto [class*="bg-black"], .theme-auto header, .theme-auto nav { background-color: #ffffff !important; backdrop-filter: none !important; }
  .theme-auto [class*="bg-[#080808]"], .theme-auto [class*="bg-[#181818]"], .theme-auto [class*="bg-[#202327]"] { background-color: #ffffff !important; }
  .theme-auto [class*="bg-[#2f3336]"] { background-color: #cfd9de !important; }
  .theme-auto [class*="text-[#e7e9ea]"], .theme-auto [class*="text-zinc-100"] { color: #0f1419 !important; }
  .theme-auto [class*="text-[#71767b]"], .theme-auto [class*="text-zinc-"] { color: #536471 !important; }
  .theme-auto [class*="border-[#2f3336]"] { border-color: #eff3f4 !important; }
  .theme-auto [class*="border-zinc-800"] { border-color: #e5e7eb !important; }
}
`;

/** 端末の設定に合わせた色の上書きを入れる（画面の中に1つ置く） */
export default function ThemeStyle() {
  return <style>{LIGHT_CSS}</style>;
}
