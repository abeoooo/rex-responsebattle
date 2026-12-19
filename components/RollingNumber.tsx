// このファイルは何をするか：
// 数字が変わったとき、新しい数字が下から転がってくる（ドラムロール風の）表示をする部品。
// SNSのいいね数などが増えたときの動きをまねしている。
// 動きはブラウザの Web Animations API（element.animate）で付けるので、CSS の追加はいらない。

"use client";

import { useEffect, useRef } from "react";

export default function RollingNumber({ value, format = String }: { value: number; format?: (n: number) => string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const prev = useRef(value); // 前に表示していた数

  useEffect(() => {
    if (prev.current === value) return; // 最初の表示や、数が変わっていないときは動かさない
    const up = value > prev.current; // 増えたら下から、減ったら上から
    prev.current = value;
    ref.current?.animate(
      [
        { transform: `translateY(${up ? "" : "-"}90%)`, opacity: 0 },
        { transform: "translateY(0)", opacity: 1 },
      ],
      { duration: 280, easing: "ease-out" },
    );
  }, [value]);

  return (
    // overflow-hidden で、転がってくる途中の数字を枠の外に見せない
    <span className="inline-flex overflow-hidden">
      <span ref={ref} className="inline-block tabular-nums">
        {format(value)}
      </span>
    </span>
  );
}
