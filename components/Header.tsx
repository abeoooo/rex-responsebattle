// このファイルは何をするか：
// 診断画面・結果画面の一番上に出す「バー」（左に ← ボタン、横にタイトル）。
// <Screen> の中の先頭に置く。onBack を渡したときだけ「←」が出る。

export default function Header({ onBack }: { onBack?: () => void }) {
  return (
    <header className="-mx-5 -mt-8 flex h-14 items-center gap-3 border-b border-zinc-200 dark:border-zinc-800 px-5">
      {onBack && (
        <button onClick={onBack} aria-label="戻る" className="-ml-2 px-2 text-2xl">
          ←
        </button>
      )}
      <span className="font-bold">MBTI風 性格診断</span>
    </header>
  );
}
