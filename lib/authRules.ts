// このファイルは何をするか：
// Discord ログインの「計算だけ」の部分を置く（通信やデータベースには触らない）。
//   - Discord から届いたユーザー情報を、このアプリで使う形（名前とアイコン）に直す
//   - ログイン中であることを覚えておく「セッション」の文字列を作る・確かめる
// 実際に Discord と通信する処理は app/api/auth/ にある。
//
// セッションとは：ログインした人のブラウザに持たせておく「入場券」のようなもの。
// 中身（名前など）に、サーバーだけが知っている鍵で作った署名を付けてある。
// 署名が合わないものは受け取らないので、ブラウザ側で中身を書き換えても通らない。

/** ログインした人の情報（Discord から取るのは、この3つだけ） */
export type SessionUser = {
  id: string; // Discord のユーザーID（数字の文字列）
  name: string; // 表示名
  iconUrl: string; // アイコン画像の URL
};

/** セッションの有効期限（12時間）。イベント1回ぶんを想定 */
export const SESSION_MAX_AGE_SEC = 60 * 60 * 12;

const MAX_NAME_LENGTH = 20; // 分身の名前の上限（lib/roomRules.ts）と合わせる
const DISCORD_CDN = "https://cdn.discordapp.com";

/** Discord のアイコン画像の URL を作る。アイコンを設定していない人は、Discord の初期アイコンになる */
export function discordIconUrl(id: string, avatarHash: string | null): string {
  if (avatarHash) return `${DISCORD_CDN}/avatars/${id}/${avatarHash}.png?size=128`;
  const index = Number((BigInt(id) >> BigInt(22)) % BigInt(6)); // 初期アイコンは6種類。ID から決まる
  return `${DISCORD_CDN}/embed/avatars/${index}.png`;
}

/**
 * Discord から届いたユーザー情報を、このアプリで使う形に直す。
 * 形がおかしければ null（外から届くデータなので、そのまま信じない）。
 */
export function toSessionUser(input: unknown): SessionUser | null {
  if (typeof input !== "object" || input === null) return null;
  const { id, username, global_name, avatar } = input as Record<string, unknown>;

  if (typeof id !== "string" || !/^\d{5,25}$/.test(id)) return null;

  // 表示名（global_name）があればそれを、なければユーザー名を使う
  const rawName = typeof global_name === "string" && global_name.trim() !== "" ? global_name : username;
  if (typeof rawName !== "string") return null;
  const name = [...rawName.trim()].slice(0, MAX_NAME_LENGTH).join(""); // 絵文字が途中で切れないように、文字単位で切る
  if (name === "") return null;

  const avatarHash = typeof avatar === "string" && /^(a_)?[0-9a-f]{32}$/.test(avatar) ? avatar : null;
  return { id, name, iconUrl: discordIconUrl(id, avatarHash) };
}

/**
 * ログインのあとに戻る先（next）が、このサイトの中のパスかを確かめる。
 * 外のサイトへ飛ばされないように、"/" で始まるパスだけを通す。おかしければ "/" にする。
 */
export function safeNextPath(input: unknown): string {
  if (typeof input !== "string") return "/";
  if (!input.startsWith("/") || input.startsWith("//") || input.includes("\\")) return "/";
  return input;
}

/** リクエストの Cookie ヘッダーから、名前を指定して値を取り出す */
export function readCookie(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const index = part.indexOf("=");
    if (index === -1) continue;
    if (part.slice(0, index).trim() === name) return decodeURIComponent(part.slice(index + 1).trim());
  }
  return null;
}

// ===== セッションの文字列を作る・確かめる =====

const encoder = new TextEncoder();
const decoder = new TextDecoder();

/** バイト列 → URL で使える文字だけの文字列（base64url） */
function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** base64url → バイト列。形がおかしければ null */
function fromBase64Url(text: string): Uint8Array<ArrayBuffer> | null {
  try {
    const binary = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

/** 署名に使う鍵を用意する。用途ごとに違う名前（purpose）を混ぜて、同じ秘密の値を使い回さないようにする */
function importKey(secret: string, purpose: string): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", encoder.encode(`${purpose}:${secret}`), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
    "verify",
  ]);
}

const SESSION_PURPOSE = "rex-session-v1";

/** セッションの文字列を作る。「中身.署名」の形 */
export async function signSession(user: SessionUser, secret: string, nowMs: number = Date.now()): Promise<string> {
  const payload = toBase64Url(encoder.encode(JSON.stringify({ user, exp: nowMs + SESSION_MAX_AGE_SEC * 1000 })));
  const key = await importKey(secret, SESSION_PURPOSE);
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(payload)));
  return `${payload}.${toBase64Url(signature)}`;
}

/** セッションの文字列を確かめて、ログインした人の情報を返す。署名が合わない・期限切れなら null */
export async function verifySession(token: string | null, secret: string, nowMs: number = Date.now()): Promise<SessionUser | null> {
  if (!token) return null;
  const [payload, signature, ...rest] = token.split(".");
  if (!payload || !signature || rest.length > 0) return null;

  const signatureBytes = fromBase64Url(signature);
  if (!signatureBytes) return null;
  const key = await importKey(secret, SESSION_PURPOSE);
  const valid = await crypto.subtle.verify("HMAC", key, signatureBytes, encoder.encode(payload));
  if (!valid) return null;

  const payloadBytes = fromBase64Url(payload);
  if (!payloadBytes) return null;
  try {
    const data = JSON.parse(decoder.decode(payloadBytes)) as { user?: SessionUser; exp?: number };
    if (typeof data.exp !== "number" || data.exp < nowMs) return null;
    const user = data.user;
    if (!user || typeof user.id !== "string" || typeof user.name !== "string" || typeof user.iconUrl !== "string") return null;
    return { id: user.id, name: user.name, iconUrl: user.iconUrl };
  } catch {
    return null;
  }
}
