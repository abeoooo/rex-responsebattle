"use client";

// このファイルは何をするか：
// プルトゥリフレッシュ（一番上にいるときに、下へ引っ張る・上へ回すと、くるくる回って更新される動き）の部品。
//   スマホ    … 指で下へ引っ張る（タッチ）
//   パソコン  … マウスのホイールを上へ回す
// 画面が一番上（スクロールが0）のときだけ反応する。引っ張った距離が一定以上で離すと、
// 回るマークを出して少し待ってから戻る。（今は、新しい投稿は増やさず、回る動きだけを出す）
// 固定の部品（下のナビゲーションなど）が崩れないように、transform は使わず、上の余白で押し下げる。

import { useEffect, useRef, useState, type TouchEvent, type WheelEvent } from "react";

const THRESHOLD = 60; // これ以上引っ張ると、離したときに更新する（px）
// 引っ張るほど重くなる（指数関数の曲線）。指やホイールを動かした量（raw）を、実際に下がる量に直す。
// 最初は素直に動き、引っ張るほど増え方が急に鈍くなる。1点に近づくだけで、きっぱりした上限はない
const RESIST_CAP = 90; // 引っ張れる上限の目安（px）。ここに近づくほど、動きが重くなる
const RESIST_DECAY = 60; // 小さいほど、最初の動きが軽く、早く重くなる（px）
const resist = (raw: number) => RESIST_CAP * (1 - Math.exp(-raw / RESIST_DECAY));
const REFRESH_MS = 900; // 回っている時間（ms）
const RETURN_MS = 300; // 戻る時間（ms）。この間は、次の引っ張りを受け付けない
const WHEEL_IDLE_MS = 180; // ホイールが止まったと見なすまでの時間（ms）
const GESTURE_GAP_MS = 300; // これ以上間があいたら、手で新しく始めた動きと見なす（ms）
/**
 * 引っ張りの動きを持つフック。返り値の handlers を、囲む要素（div）に付ける。
 * pull（引っ張っている長さ）と refreshing（回っている最中か）を、PullIndicator に渡して表示する。
 */
export function usePullToRefresh() {
  const [pull, setPull] = useState(0); // いま引っ張っている長さ（px）
  const [refreshing, setRefreshing] = useState(false); // 更新の最中（回るマークを出している）
  const startY = useRef<number | null>(null); // 指を置いた場所（一番上にいたときだけ入る）
  const touchRaw = useRef(0); // 指を動かした量（重さを掛ける前）
  const wheelRaw = useRef(0); // ホイールを回した量（重さを掛ける前）
  const wheelTimer = useRef<number | null>(null);
  const lastWheelAt = useRef(0); // 前にホイールが動いた時刻（ms）
  const touchLocked = useRef(false); // 指の引っ張りを固定したか（戻したあと、この指の操作が終わるまで）
  const wheelLocked = useRef(false); // ホイールの引っ張りを固定したか（逆に回したあと、この動きが続く間）
  const wheelArmed = useRef(false); // いまのホイールの動きが「一番上で手で始めた」ものか（勢いで上まで来たものは対象外）
  const refreshTimer = useRef<number | null>(null);
  const arrivedUp = useRef(false); // 勢いで上まで来た直後か（手で下へ動かす、または指で触れるまでは、ホイールの引っ張りを始めない）
  const busy = useRef(false); // 2（回る）と3（戻る）の途中か。途中のあいだは、次の引っ張りを受け付けない

  // 指を離したあとの三つの工程：
  //   2. 回る（更新の最中。足りないときは、この工程はなし）→ 3. 戻る（矢印の枠が縮む）
  // 1の引っ張りが終わってから、3の戻るまで全部終わるまで、次の引っ張りは受け付けない（busy）
  const finish = (d: number) => {
    busy.current = true;
    if (d < THRESHOLD) {
      setPull(0); // 3. 戻る
      refreshTimer.current = window.setTimeout(() => {
        busy.current = false;
      }, RETURN_MS);
      return;
    }
    setRefreshing(true); // 2. 回る（高さは引っ張った位置のまま。急に上へずれないようにする）
    refreshTimer.current = window.setTimeout(() => {
      setRefreshing(false);
      setPull(0); // 3. 戻る
      refreshTimer.current = window.setTimeout(() => {
        busy.current = false;
      }, RETURN_MS);
    }, REFRESH_MS);
  };

  // 下から上へ動いて、ちょうど一番上に着いたときを覚える（勢いで上まで来た、という印）
  useEffect(() => {
    let prevY = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      if (prevY > 0 && y === 0) arrivedUp.current = true;
      prevY = y;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // 画面から離れるときに、タイマーを止める
  useEffect(
    () => () => {
      if (wheelTimer.current !== null) window.clearTimeout(wheelTimer.current);
      if (refreshTimer.current !== null) window.clearTimeout(refreshTimer.current);
    },
    [],
  );


  // ===== スマホ（指） =====
  const onTouchStart = (e: TouchEvent) => {
    if (busy.current || refreshing || window.scrollY > 0) {
      startY.current = null; // 一番上でなければ、引っ張りは始めない
      return;
    }
    arrivedUp.current = false; // 指で触れたら、勢いは止まっている（指の引っ張りは始められる）
    startY.current = e.touches[0].clientY;
  };

  const onTouchMove = (e: TouchEvent) => {
    if (startY.current === null || touchLocked.current) return;
    const dy = e.touches[0].clientY - startY.current;
    if (dy <= 0 || window.scrollY > 0) {
      // 引っ張りの途中で指を戻したら、この指の操作が終わるまで固定する（また引っ張っても、一から数えない）
      if (touchRaw.current > 0) touchLocked.current = true;
      return;
    }
    touchRaw.current = dy;
    setPull(resist(dy));
  };

  const onTouchEnd = () => {
    const d = resist(touchRaw.current);
    startY.current = null;
    touchRaw.current = 0;
    touchLocked.current = false;
    if (d > 0) finish(d);
    else setPull(0);
  };

  // ===== パソコン（マウスのホイール） =====
  // 一番上で、ホイールを上へ回すと引っ張った扱いになる。止まったら（少し待ったら）離した扱いにする
  const onWheel = (e: WheelEvent) => {
    const now = Date.now();
    const gap = now - lastWheelAt.current;
    lastWheelAt.current = now;
    if (e.deltaY > 0) arrivedUp.current = false; // 手で下へ動かしたので、次に上へ戻ったときは引っ張りを始められる
    // 少し間があいてから始まった動きは、手で新しく始めたもの。そのとき一番上にいたときだけ対象にする。
    // 途切れずに続く動き（勢いで上まで来たもの）は、対象にしない
    if (gap > GESTURE_GAP_MS) {
      wheelArmed.current = window.scrollY === 0 && !arrivedUp.current;
      wheelLocked.current = false;
      wheelRaw.current = 0;
    }
    if (!wheelArmed.current || busy.current || refreshing || window.scrollY > 0) return;
    if (e.deltaY >= 0) {
      // 引っ張りの途中で逆に回したら、この動きが続く間は固定する（また上へ回しても、一から数えない）
      if (wheelRaw.current > 0) wheelLocked.current = true;
      return;
    }
    if (wheelLocked.current) return;
    wheelRaw.current += -e.deltaY;
    setPull(resist(wheelRaw.current));
    if (wheelTimer.current !== null) window.clearTimeout(wheelTimer.current);
    wheelTimer.current = window.setTimeout(() => {
      const d = resist(wheelRaw.current);
      wheelRaw.current = 0;
      wheelLocked.current = false;
      wheelTimer.current = null;
      finish(d);
    }, WHEEL_IDLE_MS);
  };

  return {
    handlers: { onTouchStart, onTouchMove, onTouchEnd, onTouchCancel: onTouchEnd, onWheel },
    pull,
    refreshing,
  };
}

/**
 * 回るマーク（引っ張った分だけ高さが出る）。タブ（ヘッダー）の下に置くと、タブの下で回って見える。
 * 高さは transition で滑らかに変わる（戻るときも、滑らかに縮む）。
 */
export function PullIndicator({ pull, refreshing }: { pull: number; refreshing: boolean }) {
  const ready = pull >= THRESHOLD; // 離すと更新する状態になった
  return (
    <div className="pointer-events-none relative w-full overflow-hidden transition-[height] duration-300" style={{ height: pull }}>
      <div className="absolute inset-x-0 bottom-0 flex justify-center pb-2">
        <span
          className={`flex h-8 w-8 items-center justify-center rounded-full border border-[#2f3336] bg-black text-[16px] text-[#1d9bf0] ${refreshing ? "animate-spin" : ""}`}
          style={{ transform: refreshing ? undefined : `rotate(${ready ? 180 : Math.min(pull * 3, 180)}deg)`, opacity: refreshing ? 1 : Math.min(pull / THRESHOLD, 1) }}
          aria-hidden="true"
        >
          {refreshing ? "◌" : "↓"}
        </span>
      </div>
    </div>
  );
}
