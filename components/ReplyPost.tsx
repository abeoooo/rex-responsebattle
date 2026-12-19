// このファイルは何をするか：
// バトル画面の発言を「SNSの返信スレッド」風に表示する部品（黒背景向け）。
// 左にアイコン（名前の1文字目）、右に名前・タイプ・返信先・本文・審判の点数を並べる。
// isLast が false のときは、アイコンの下に次の発言へつながる縦線を引く。

type Props = {
  name: string; // 発言した分身の名前
  type: string; // 分身のタイプ名（名前の横に小さく出す）
  replyTo: string | null; // 返信先の名前（最初の発言は null）
  text: string; // 発言内容
  color: "red" | "blue"; // アイコンの色（プレイヤー1 = 赤、プレイヤー2 = 青）
  damage: number; // この発言で相手に与えたダメージ
  fun: number; // 審判の「面白さ」の点数（いいね数っぽく出す）
  isLast: boolean; // スレッドの最後の発言かどうか
};

export default function ReplyPost({ name, type, replyTo, text, color, damage, fun, isLast }: Props) {
  const iconColor = color === "red" ? "bg-rose-500" : "bg-sky-500";

  return (
    <article className="flex gap-3">
      {/* 左側：アイコンと、次の発言へつながる線 */}
      <div className="flex flex-col items-center">
        <div
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-lg font-bold text-white ${iconColor}`}
        >
          {name.slice(0, 1)}
        </div>
        {!isLast && <div className="mt-1 w-0.5 flex-1 bg-zinc-700" />}
      </div>

      {/* 右側：名前・本文・リアクション */}
      <div className="min-w-0 flex-1 pb-5">
        <p className="truncate text-sm">
          <span className="font-bold text-white">{name}</span>
          <span className="ml-1 text-zinc-500">{type}</span>
        </p>
        {replyTo && (
          <p className="text-xs text-zinc-500">
            返信先: <span className="text-sky-400">@{replyTo}</span>
          </p>
        )}
        <p className="mt-1 whitespace-pre-wrap text-[15px] leading-relaxed text-zinc-100">{text}</p>

        {/* リアクション欄：ダメージと、面白さの点数をいいね数っぽく表示 */}
        <div className="mt-2 flex gap-6 text-xs text-zinc-500">
          <span>💬</span>
          <span className="font-bold text-rose-400">💥 {damage}</span>
          <span>❤️ {fun}</span>
        </div>
      </div>
    </article>
  );
}
