// このファイルは何をするか：
// 人の丸いアイコンを出す部品。@ID から public/avatars/ のアイコン画像を探して出す。
// 画像がない人は、これまでどおり絵文字や名前の1文字目を色つきの丸で出す。
// アイコン画像について：
//   人のイラストは DiceBear（https://www.dicebear.com）の「Notionists」「Lorelei」で作ったもの（どちらも CC0 = 自由に使ってよい）
//   お店・bot・審判のロゴは、このアプリ用に作ったもの。ハックツ中の人チャンネルはチャンネルのアイコン
// レスバの2人（@player1・@player2）は、Discord でログインして参加した人なら、その人の Discord のアイコンを出す
//   （分身の iconUrl。PC の待機画面で開始したときに付く。lib/roomRules.ts の pickFighters）

"use client";

import Image from "next/image";
import type { MouseEvent } from "react";
import { useGame } from "@/context/GameContext";
import { isDiscordIconUrl } from "@/lib/roomRules";

/** レスバの2人の @ID（何番目の分身か） */
const PLAYER_HANDLES: Record<string, 0 | 1> = { "@player1": 0, "@player2": 1 };

// アイコン画像がある人の @ID（ファイル名は @ を取ったもの + .svg）
const AVATAR_HANDLES = new Set([
  "@player1",
  "@player2",
  "@judge",
  "@nekomaru_daily",
  "@asakatsu_oji",
  "@ramen_meguri",
  "@daigakusei_bot",
  "@tenki_hito",
  "@game_shitai",
  "@panko_bakery",
  "@kintore_bu",
  "@gussuri_pillow",
  "@ronpa_juku",
  "@mental_drink",
  "@torisugari_neko",
  "@yajiuma_01",
  "@chuuritsu",
  "@popcorn_kakari",
  "@matome_shokunin",
  "@tsukkomi_tantou",
  "@heiwa_shugi",
  "@shinpan_fan",
  "@shinya_fukurou",
  "@kuuki_yomu",
  // 新しく足した一般のアカウント（X の初期アイコンに近い、グレーのシルエット）
  "@nekojarashi_nou",
  "@shinya_jisui",
  "@toshokan_hito",
  "@inu_sanpo",
  "@densha_nemuri",
  "@jitensha_tsukin",
  "@weekend_piano",
  "@kanyou_shokubutsu",
]);
const SPECIAL_ICONS: Record<string, string> = {
  "@hackz_nakanohito_ch": "/hackz_nakanohito_icon.jpg",
  "@progateJP": "/avatars/progateJP.jpg", // Progate（スポンサー）のアイコン画像
  "@dip_pr_": "/avatars/dip_pr_.png", // ディップ株式会社のアイコン画像
  "@techhouse_works": "/avatars/techhouse_works.png", // TechHouse.Works株式会社のアイコン画像
  "@rizap_tech_pr": "/avatars/rizap_tech_pr.png", // RIZAPテクノロジーズ株式会社のアイコン画像
  "@nulabjp": "/avatars/nulabjp.png", // 株式会社ヌーラボのアイコン画像
};

/** @ID からアイコン画像のパスを返す（なければ undefined） */
export function iconUrlOf(handle: string | undefined) {
  if (!handle) return undefined;
  if (SPECIAL_ICONS[handle]) return SPECIAL_ICONS[handle];
  return AVATAR_HANDLES.has(handle) ? `/avatars/${handle.slice(1)}.svg` : undefined;
}

export default function UserIcon({
  handle,
  icon,
  color = "bg-[#333639]",
  size = 40,
  textClass = "text-xl",
  className = "",
  onClick,
}: {
  handle?: string; // @ID（アイコン画像を探すのに使う）
  icon: string; // 画像がないときに出す文字（絵文字や名前の1文字目）
  color?: string; // 画像がないときの丸の色
  size?: number; // 大きさ（px）
  textClass?: string; // 画像がないときの文字の大きさ
  className?: string;
  onClick?: (e: MouseEvent) => void;
}) {
  const { avatars } = useGame();
  const clickable = onClick ? "cursor-pointer" : "";

  // レスバの2人で、Discord のアイコンがあれば、それを出す
  const player = handle === undefined ? undefined : PLAYER_HANDLES[handle];
  const discordIcon = player === undefined ? undefined : avatars?.[player].iconUrl;
  if (isDiscordIconUrl(discordIcon)) {
    return (
      // Discord のアイコン。外のサイトの画像なので、Next.js の画像の仕組み（next/image）は使わず、そのまま表示する
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={discordIcon}
        alt=""
        width={size}
        height={size}
        onClick={onClick}
        style={{ width: size, height: size }}
        className={`shrink-0 rounded-full bg-[#333639] object-cover ${clickable} ${className}`}
      />
    );
  }

  const url = iconUrlOf(handle);
  if (url) {
    return (
      <Image
        src={url}
        alt=""
        width={size}
        height={size}
        onClick={onClick}
        style={{ width: size, height: size }}
        className={`shrink-0 rounded-full bg-[#333639] object-cover ${clickable} ${className}`}
      />
    );
  }
  return (
    <span
      onClick={onClick}
      style={{ width: size, height: size }}
      className={`flex shrink-0 items-center justify-center rounded-full font-bold text-white ${color} ${textClass} ${clickable} ${className}`}
    >
      {icon}
    </span>
  );
}
