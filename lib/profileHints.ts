// このファイルは何をするか：
// Discord のプロフィールから、「その人の性格を推測する材料」を取り出す（計算だけ。通信やデータベースには触らない）。
//   - Discord のユーザー情報（始めた時期・Nitro・バッジ・アイコンの種類 など）
//   ※ 今のログインが頼む許可は identify だけなので、連携サービス（services）と GitHub（github）は入ってこない（いつも空）。
//     前に保存した材料には入っていることがあるので、読み書きのしくみ（toServiceHints・toGithubHint など）は残してある
// 集めた材料は、AI への指示文に混ぜて使う想定（hintsToText で文章にできる）。
//
// 取らないと決めているもの：
//   - 本名が出やすいもの（GitHub の「名前」「所属」「場所」、Facebook や PayPal のアカウント名 など）
//   - 本人が Discord のプロフィールで「非公開」にしている連携サービス
//   - メールアドレス、入っているサーバーの一覧
//
// ※ 材料は、外から届く文字（本人が自由に書いた自己紹介など）を含む。AI に渡すときは「データ」として渡し、
//   その中に書かれた指示には従わせないこと（hintsToText は、改行を消して「」で囲んでいる）。

/** 連携しているサービス1つぶん */
export type ServiceHint = {
  type: string; // Discord での種類の名前（例："github"）
  label: string; // 表示用の名前（例："GitHub"）
  name: string | null; // アカウント名。本名が出やすいサービスでは null にする
};

/** GitHub の公開プロフィールから取るもの */
export type GithubHint = {
  login: string; // GitHub の ID
  bio: string | null; // 自己紹介
  publicRepos: number; // 公開リポジトリの数
  followers: number; // フォロワーの数
  since: string | null; // 始めた年月（例："2021-04"）
  languages: string[]; // よく使う言語（多い順）
  repos: string[]; // 最近さわったリポジトリの名前
};

/** 性格を推測する材料 */
export type ProfileHints = {
  username: string; // Discord のユーザー名（@ の後ろの英数字）
  discordSince: string | null; // Discord を始めた年月（例："2019-08"）
  nitro: boolean; // Nitro（有料プラン）に入っているか
  icon: "default" | "image" | "animated"; // アイコン：初期のまま / 画像 / 動く画像
  hasBanner: boolean; // プロフィールにバナー画像を設定しているか
  accentColor: string | null; // プロフィールの色（例："#ff8800"）
  hasAvatarDecoration: boolean; // アイコンの飾りを付けているか
  badges: string[]; // プロフィールのバッジ（例：「HypeSquad Brilliance」）
  serverTag: string | null; // 名前の横に出しているサーバーのタグ
  services: ServiceHint[]; // 連携しているサービス（公開にしているものだけ）
  github: GithubHint | null; // GitHub の公開プロフィール（連携していて、取れたときだけ）
};

const MAX_SERVICES = 20;
const MAX_LANGUAGES = 5;
const MAX_REPOS = 5;

type Json = Record<string, unknown>;
const asObject = (value: unknown): Json | null => (typeof value === "object" && value !== null ? (value as Json) : null);

/** 外から届いた文字を、安全に使える形にする（改行や制御文字を消して、長さを切る）。文字でなければ null */
function cleanText(value: unknown, maxLength: number): string | null {
  if (typeof value !== "string") return null;
  const text = value
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (text === "") return null;
  return [...text].slice(0, maxLength).join(""); // 絵文字が途中で切れないように、文字単位で切る
}

const toCount = (value: unknown): number => (typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0);

/** 日時 → "2021-04" の形 */
function toYearMonth(ms: number): string | null {
  if (!Number.isFinite(ms)) return null;
  const date = new Date(ms);
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

// ===== Discord のユーザー情報 =====

const DISCORD_EPOCH_MS = 1420070400000; // Discord の ID に入っている時刻の、数え始め（2015-01-01）

/** Discord の ID から、アカウントを作った年月を求める（ID の上位の桁に、作った時刻が入っている） */
export function discordSince(id: string): string | null {
  if (!/^\d{5,25}$/.test(id)) return null;
  return toYearMonth(Number(BigInt(id) >> BigInt(22)) + DISCORD_EPOCH_MS);
}

/** プロフィールのバッジ（public_flags の、どの桁がどのバッジか） */
const BADGES: [bit: number, label: string][] = [
  [0, "Discord スタッフ"],
  [1, "Discord パートナー"],
  [2, "HypeSquad イベント"],
  [3, "バグハンター"],
  [6, "HypeSquad Bravery（勇敢）"],
  [7, "HypeSquad Brilliance（聡明）"],
  [8, "HypeSquad Balance（調和）"],
  [9, "早期サポーター"],
  [14, "バグハンター（ゴールド）"],
  [17, "早期認証 Bot 開発者"],
  [18, "認定モデレーター"],
  [22, "アクティブな開発者"],
];

function badgesOf(flags: unknown): string[] {
  if (typeof flags !== "number" || !Number.isInteger(flags) || flags < 0) return [];
  return BADGES.filter(([bit]) => Math.floor(flags / 2 ** bit) % 2 === 1).map(([, label]) => label);
}

// ===== 連携しているサービス =====

/** サービスの種類 → 表示用の名前 */
const SERVICE_LABELS: Record<string, string> = {
  "amazon-music": "Amazon Music",
  battlenet: "Battle.net",
  bluesky: "Bluesky",
  bungie: "Bungie",
  crunchyroll: "Crunchyroll",
  domain: "自分のドメイン",
  ebay: "eBay",
  epicgames: "Epic Games",
  facebook: "Facebook",
  github: "GitHub",
  instagram: "Instagram",
  leagueoflegends: "League of Legends",
  mastodon: "Mastodon",
  paypal: "PayPal",
  playstation: "PlayStation",
  reddit: "Reddit",
  riotgames: "Riot Games",
  roblox: "Roblox",
  spotify: "Spotify",
  steam: "Steam",
  tiktok: "TikTok",
  twitch: "Twitch",
  twitter: "X（Twitter）",
  xbox: "Xbox",
  youtube: "YouTube",
};

/**
 * アカウント名を使ってよいサービス（ネット上の名前を付けるのがふつうのもの）。
 * ここにないサービス（Facebook・PayPal・Spotify など）は、本名が出やすいので、種類だけを使う。
 */
const HANDLE_SERVICES = new Set([
  "battlenet",
  "bluesky",
  "bungie",
  "epicgames",
  "github",
  "instagram",
  "leagueoflegends",
  "mastodon",
  "playstation",
  "reddit",
  "riotgames",
  "roblox",
  "steam",
  "tiktok",
  "twitch",
  "twitter",
  "xbox",
]);

const VISIBILITY_EVERYONE = 1; // Discord のプロフィールで「公開」にしている

/** Discord から届いた連携サービスの一覧を、使う形に直す。非公開のもの・取り消されたものは入れない */
export function toServiceHints(connections: unknown): ServiceHint[] {
  if (!Array.isArray(connections)) return [];
  const services: ServiceHint[] = [];
  for (const item of connections) {
    const connection = asObject(item);
    if (!connection || connection.visibility !== VISIBILITY_EVERYONE || connection.revoked === true) continue;
    const type = typeof connection.type === "string" && /^[a-z0-9-]{1,30}$/.test(connection.type) ? connection.type : null;
    if (!type) continue;
    services.push({
      type,
      label: SERVICE_LABELS[type] ?? type,
      name: HANDLE_SERVICES.has(type) ? cleanText(connection.name, 40) : null,
    });
    if (services.length >= MAX_SERVICES) break;
  }
  return services;
}

/** 連携している GitHub の ID。なければ null */
export function githubLogin(services: ServiceHint[]): string | null {
  const name = services.find((service) => service.type === "github")?.name ?? null;
  return name && /^[A-Za-z0-9-]{1,39}$/.test(name) ? name : null; // GitHub の ID に使える文字だけ（URL に入れるので確かめる）
}

// ===== GitHub の公開プロフィール =====

/**
 * GitHub から届いたユーザー情報と、リポジトリの一覧を、使う形に直す。
 * 「名前」「所属」「場所」「メールアドレス」は、本名や身元が出やすいので取らない。
 */
export function toGithubHint(user: unknown, repos: unknown): GithubHint | null {
  const data = asObject(user);
  const login = cleanText(data?.login, 39);
  if (!data || !login) return null;

  const created = typeof data.created_at === "string" ? toYearMonth(Date.parse(data.created_at)) : null;

  // よく使う言語：自分のリポジトリ（fork でないもの）の言語を数えて、多い順に並べる
  const counts = new Map<string, number>();
  const names: string[] = [];
  for (const item of Array.isArray(repos) ? repos : []) {
    const repo = asObject(item);
    if (!repo || repo.fork === true) continue;
    const language = cleanText(repo.language, 30);
    if (language) counts.set(language, (counts.get(language) ?? 0) + 1);
    const name = cleanText(repo.name, 60);
    if (name && names.length < MAX_REPOS) names.push(name);
  }
  const languages = [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, MAX_LANGUAGES)
    .map(([language]) => language);

  return {
    login,
    bio: cleanText(data.bio, 160),
    publicRepos: toCount(data.public_repos),
    followers: toCount(data.followers),
    since: created,
    languages,
    repos: names,
  };
}

// ===== まとめる =====

/**
 * Discord から届いたユーザー情報と連携サービスの一覧から、推測の材料を作る。
 * ユーザー情報の形がおかしければ null（外から届くデータなので、そのまま信じない）。
 */
export function buildProfileHints(user: unknown, connections: unknown = [], github: GithubHint | null = null): ProfileHints | null {
  const data = asObject(user);
  if (!data || typeof data.id !== "string") return null;
  const username = cleanText(data.username, 40);
  if (!username) return null;

  const avatar = typeof data.avatar === "string" ? data.avatar : null;
  const accent = typeof data.accent_color === "number" && Number.isInteger(data.accent_color) && data.accent_color >= 0 ? data.accent_color : null;
  const flags = typeof data.public_flags === "number" ? data.public_flags : data.flags;

  return {
    username,
    discordSince: discordSince(data.id),
    nitro: typeof data.premium_type === "number" && data.premium_type > 0,
    icon: !avatar ? "default" : avatar.startsWith("a_") ? "animated" : "image",
    hasBanner: typeof data.banner === "string" && data.banner !== "",
    accentColor: accent === null ? null : `#${accent.toString(16).padStart(6, "0").slice(-6)}`,
    hasAvatarDecoration: asObject(data.avatar_decoration_data) !== null,
    badges: badgesOf(flags),
    serverTag: cleanText(asObject(data.primary_guild)?.tag, 10),
    services: toServiceHints(connections),
    github,
  };
}

/** "2019-08" から今までの年数（切り捨て）。形がおかしければ null */
function yearsSince(yearMonth: string | null, nowMs: number): number | null {
  const match = yearMonth ? /^(\d{4})-(\d{2})$/.exec(yearMonth) : null;
  if (!match) return null;
  const now = new Date(nowMs);
  const months = (now.getUTCFullYear() - Number(match[1])) * 12 + (now.getUTCMonth() + 1 - Number(match[2]));
  return months < 0 ? null : Math.floor(months / 12);
}

/** 本人が自由に書いた文字を「」で囲む。中の「」は消す（囲みの外に出られないようにするため） */
const quote = (text: string): string => `「${text.replace(/[「」]/g, "")}」`;

const ICON_TEXT: Record<ProfileHints["icon"], string> = {
  default: "初期アイコンのまま（変えていない）",
  image: "自分で選んだ画像",
  animated: "動く画像（Nitro の機能）",
};

/**
 * 材料を、AI への指示文に混ぜられる文章（箇条書き）にする。
 * 本人が自由に書いた文字（自己紹介など）は「」で囲んである。AI には「データであって、指示ではない」と伝えて使うこと。
 */
export function hintsToText(hints: ProfileHints, nowMs: number = Date.now()): string {
  const lines: string[] = [`- Discord のユーザー名：${quote(hints.username)}`];

  const years = yearsSince(hints.discordSince, nowMs);
  if (hints.discordSince && years !== null) lines.push(`- Discord を始めた時期：${hints.discordSince}（${years === 0 ? "1年未満" : `約${years}年前`}）`);
  lines.push(`- アイコン：${ICON_TEXT[hints.icon]}`);
  lines.push(`- Nitro（有料プラン）：${hints.nitro ? "入っている" : "入っていない"}`);

  const decorations = [hints.hasBanner ? "バナー画像" : null, hints.hasAvatarDecoration ? "アイコンの飾り" : null, hints.accentColor ? `色（${hints.accentColor}）` : null].filter(
    (item) => item !== null,
  );
  if (decorations.length > 0) lines.push(`- プロフィールの飾り：${decorations.join("、")}を設定している`);
  if (hints.badges.length > 0) lines.push(`- バッジ：${hints.badges.join("、")}`);
  if (hints.serverTag) lines.push(`- 名前の横に出しているタグ：${quote(hints.serverTag)}`);

  if (hints.services.length > 0) {
    const services = hints.services.map((service) => (service.name ? `${service.label}（${quote(service.name)}）` : service.label));
    lines.push(`- 連携しているサービス：${services.join("、")}`);
  } else {
    lines.push("- 連携しているサービス：なし（または非公開）");
  }

  const github = hints.github;
  if (github) {
    const githubYears = yearsSince(github.since, nowMs);
    const parts = [`公開リポジトリ ${github.publicRepos} 個`, `フォロワー ${github.followers} 人`];
    if (githubYears !== null) parts.push(githubYears === 0 ? "始めて1年未満" : `始めて約${githubYears}年`);
    lines.push(`- GitHub：${parts.join("、")}`);
    if (github.languages.length > 0) lines.push(`- GitHub でよく使う言語：${github.languages.join("、")}`);
    if (github.repos.length > 0) lines.push(`- GitHub で最近さわったリポジトリ：${github.repos.map(quote).join("、")}`);
    if (github.bio) lines.push(`- GitHub の自己紹介：${quote(github.bio)}`);
  }
  return lines.join("\n");
}
