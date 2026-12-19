// このファイルは何をするか：
// Discord のチャンネルに出す「診断を始める」ボタンまわりの、計算だけの部分を置く。
//   - Discord から届いた知らせが、本当に Discord からのものかを確かめる（署名のチェック）
//   - コマンドの定義、チャンネルに出すメッセージ、ボタンを押した人への返事の形を作る
// 実際に Discord とやり取りする処理は app/api/discord/ にある。
//
// 流れ：
//   1. 司会の人が、Discord のチャンネルで「/タイプ診断」と打つ（最初に1回だけ）
//   2. そのチャンネルに「診断を始める」ボタン付きのメッセージが出る。PC の QR は、そのチャンネルを開くものになる
//   3. 参加者がボタンを押すと、その人にだけ見える返事で「診断へ進む」リンクが届く
//   4. リンクを開くと、Discord の名前とアイコンが入った状態で診断が始まる（パスワードの入力は要らない）
//
// ボタンは2種類ある：
//   いつでも使えるボタン   … 「/タイプ診断」で出る。押したときに受付中の、いちばん新しい部屋に入る
//   部屋を決めたボタン     … 「/タイプ診断 コード:XXXX」で出る。その部屋にだけ入る（部屋を同時にいくつも開くとき用）
//
// ※ レスバ（口論バトル）のことは内緒なので、Discord に出す文言にも「分身」「レスバ」「バトル」などを入れないこと。

/** Discord から届く「知らせ」（interaction）の種類 */
export const InteractionType = { PING: 1, COMMAND: 2, COMPONENT: 3 } as const;
/** Discord への返事の種類 */
export const ResponseType = { PONG: 1, MESSAGE: 4 } as const;

const FLAG_EPHEMERAL = 64; // 押した本人にだけ見えるメッセージにする印
const COMPONENT_ACTION_ROW = 1;
const COMPONENT_BUTTON = 2;
const BUTTON_PRIMARY = 1; // 色付きのふつうのボタン
const BUTTON_LINK = 5; // 押すとリンクが開くボタン
const OPTION_STRING = 3;
const PERMISSION_MANAGE_GUILD = "32"; // 「サーバー管理」の権限

/** コマンドの名前と、コードを入れる欄の名前 */
export const COMMAND_NAME = "タイプ診断";
export const COMMAND_OPTION_CODE = "コード";

/** いつでも使えるボタンに付ける目印 */
const START_ANY = "start";
/** 部屋を決めたボタンに付ける目印の先頭。後ろに部屋コードを付ける（例："start:K7QM"） */
const START_PREFIX = "start:";

/** Discord に登録するコマンドの定義 */
export const COMMANDS = [
  {
    name: COMMAND_NAME,
    description: "タイプ診断の入口を、このチャンネルに出します",
    type: 1, // スラッシュコマンド
    default_member_permissions: PERMISSION_MANAGE_GUILD, // 最初は、サーバーを管理できる人だけが使える
    integration_types: [0], // サーバーに追加して使う
    contexts: [0], // サーバーの中だけで使える（DM では使えない）
    options: [
      {
        type: OPTION_STRING,
        name: COMMAND_OPTION_CODE,
        description: "（ふだんは空でよい）この部屋だけの入口にするときに、PC の画面の 4 文字を入れる",
        required: false,
        min_length: 4,
        max_length: 4,
      },
    ],
  },
];

// ===== 署名のチェック =====

/** 16進数の文字列 → バイト列。形がおかしければ null */
function hexToBytes(hex: string): Uint8Array<ArrayBuffer> | null {
  if (hex.length === 0 || hex.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(hex)) return null;
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return bytes;
}

/**
 * 届いた知らせが、本当に Discord からのものかを確かめる。
 * Discord は、知らせに「署名」を付けて送ってくる。アプリごとの公開鍵で確かめて、合わなければ受け取らない
 * （この入口の URL は誰でも叩けるので、これがないと、Discord のふりをした人に好きな名前で入られてしまう）。
 */
export async function verifyDiscordSignature(
  publicKeyHex: string,
  signatureHex: string | null,
  timestamp: string | null,
  body: string,
): Promise<boolean> {
  if (!signatureHex || !timestamp) return false;
  const publicKey = hexToBytes(publicKeyHex);
  const signature = hexToBytes(signatureHex);
  if (!publicKey || !signature) return false;
  try {
    const key = await crypto.subtle.importKey("raw", publicKey, { name: "Ed25519" }, false, ["verify"]);
    return await crypto.subtle.verify({ name: "Ed25519" }, key, signature, new TextEncoder().encode(timestamp + body));
  } catch {
    return false;
  }
}

// ===== 届いた知らせから、必要なところを取り出す =====

type Json = Record<string, unknown>;
const asObject = (value: unknown): Json | null => (typeof value === "object" && value !== null ? (value as Json) : null);

/** 打たれたのが「タイプ診断」のコマンドかどうか */
export function isDiagnosisCommand(interaction: unknown): boolean {
  return asObject(asObject(interaction)?.data)?.name === COMMAND_NAME;
}

/** コマンドに入力された部屋コードを取り出す。入力されていなければ null */
export function commandRoomCode(interaction: unknown): string | null {
  const data = asObject(asObject(interaction)?.data);
  if (data?.name !== COMMAND_NAME || !Array.isArray(data.options)) return null;
  const option = data.options.map(asObject).find((o) => o?.name === COMMAND_OPTION_CODE);
  return typeof option?.value === "string" ? option.value : null;
}

/** 押されたボタンの行き先。room = 決まった部屋、latest = 受付中のいちばん新しい部屋 */
export type ButtonTarget = { kind: "room"; code: string } | { kind: "latest" };

/** 押されたボタンの目印から、行き先を取り出す。「診断を始める」ボタンでなければ null */
export function buttonTarget(interaction: unknown): ButtonTarget | null {
  const customId = asObject(asObject(interaction)?.data)?.custom_id;
  if (customId === START_ANY) return { kind: "latest" };
  if (typeof customId === "string" && customId.startsWith(START_PREFIX)) {
    return { kind: "room", code: customId.slice(START_PREFIX.length) };
  }
  return null;
}

/**
 * ボタンを押した人の情報を取り出す（lib/authRules.ts の toSessionUser に渡せる形）。
 * サーバーの中でのニックネームがあれば、それを表示名として使う。
 */
export function interactionUser(interaction: unknown): unknown {
  const root = asObject(interaction);
  const member = asObject(root?.member);
  const user = asObject(member?.user) ?? asObject(root?.user);
  if (!user) return null;
  const nick = typeof member?.nick === "string" && member.nick.trim() !== "" ? member.nick : null;
  return nick ? { ...user, global_name: nick } : user;
}

/** コマンドが打たれたチャンネルを開く URL（QR コードにする。スマホでは Discord のアプリが開く） */
export function channelUrl(interaction: unknown): string | null {
  const root = asObject(interaction);
  const guildId = root?.guild_id;
  const channelId = root?.channel_id;
  if (typeof guildId !== "string" || typeof channelId !== "string") return null;
  if (!/^\d+$/.test(guildId) || !/^\d+$/.test(channelId)) return null;
  return `https://discord.com/channels/${guildId}/${channelId}`;
}

// ===== Discord への返事を作る =====

/** 押した本人にだけ見える、文字だけの返事 */
export function ephemeralReply(content: string) {
  return { type: ResponseType.MESSAGE, data: { content, flags: FLAG_EPHEMERAL } };
}

/**
 * チャンネルに出す、「診断を始める」ボタン付きのメッセージ。
 * roomCode が null なら、いつでも使えるボタン（押したときに受付中の部屋に入る）になる。
 */
export function inviteMessage(roomCode: string | null, questionCount: number) {
  const customId = roomCode ? `${START_PREFIX}${roomCode}` : START_ANY;
  return {
    type: ResponseType.MESSAGE,
    data: {
      content: `## タイプ診断\n${questionCount}の質問で、あなたの性格タイプがわかります。\n下のボタンから始めよう 👇`,
      components: [
        {
          type: COMPONENT_ACTION_ROW,
          components: [{ type: COMPONENT_BUTTON, style: BUTTON_PRIMARY, label: "診断を始める", custom_id: customId }],
        },
      ],
    },
  };
}

/** ボタンを押した人への返事。本人にだけ見えて、「診断へ進む」リンクが付いている */
export function ticketReply(url: string) {
  return {
    type: ResponseType.MESSAGE,
    data: {
      content: "準備ができました。下のボタンから診断へ進んでください。\n（このメッセージは、あなたにだけ見えています）",
      flags: FLAG_EPHEMERAL,
      components: [
        {
          type: COMPONENT_ACTION_ROW,
          components: [{ type: COMPONENT_BUTTON, style: BUTTON_LINK, label: "診断へ進む", url }],
        },
      ],
    },
  };
}
