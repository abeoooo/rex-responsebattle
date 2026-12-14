// このファイルは何をするか：
// 吹き出しの部品。バトル画面で発言を表示する。左右どちら寄せかを side で指定する。

type Props = {
  name: string;
  text: string;
  side: "left" | "right";
};

export default function SpeechBubble({ name, text, side }: Props) {
  const isLeft = side === "left";
  return (
    <div className={`flex flex-col ${isLeft ? "items-start" : "items-end"}`}>
      <span className="mb-1 text-xs text-zinc-500">{name}</span>
      <div
        className={`max-w-[80%] rounded-2xl px-4 py-2 text-sm ${
          isLeft ? "rounded-tl-none bg-rose-100" : "rounded-tr-none bg-sky-100"
        }`}
      >
        {text}
      </div>
    </div>
  );
}
