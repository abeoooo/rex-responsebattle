// このファイルは何をするか：
// HPバーの部品。バトル画面で使う。見た目を変えたいときはここを直す。

import { MAX_HP } from "@/lib/battle";
import { PLAYER_BG, type PlayerColor } from "@/lib/players";

type Props = {
  name: string;
  hp: number;
  color: PlayerColor;
};

export default function HpBar({ name, hp, color }: Props) {
  const percent = Math.max(0, (hp / MAX_HP) * 100);
  const barColor = PLAYER_BG[color];

  return (
    <div className="w-full">
      <div className="mb-1 flex justify-between text-[13px]">
        <span className="truncate font-bold text-[#e7e9ea]">{name}</span>
        <span className="shrink-0 text-[#71767b]">
          {hp} / {MAX_HP}
        </span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#2f3336]">
        <div className={`h-full ${barColor} transition-all duration-700`} style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}
