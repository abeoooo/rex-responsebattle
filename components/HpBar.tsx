// このファイルは何をするか：
// HPバーの部品。バトル画面で使う。見た目を変えたいときはここを直す。

import { MAX_HP } from "@/lib/battle";

type Props = {
  name: string;
  hp: number;
  color: "red" | "blue";
};

export default function HpBar({ name, hp, color }: Props) {
  const percent = Math.max(0, (hp / MAX_HP) * 100);
  const barColor = color === "red" ? "bg-rose-500" : "bg-sky-500";

  return (
    <div className="w-full">
      <div className="mb-1 flex justify-between text-sm font-bold">
        <span>{name}</span>
        <span>
          {hp} / {MAX_HP}
        </span>
      </div>
      <div className="h-4 w-full overflow-hidden rounded-full bg-zinc-800">
        <div className={`h-full ${barColor} transition-all duration-700`} style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}
