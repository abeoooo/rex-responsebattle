// このファイルは何をするか：
// ログインのときに、性格を推測する材料（lib/profileHints.ts）を集めて、データベースに保存する。
// サーバー側（app/api/auth/）からだけ使う。
//
// GitHub を連携している人は、GitHub の公開プロフィールも見に行く（だれでも見られる情報。ログインは要らない）。
// GitHub は、鍵なしだと 1 時間に 60 回までしか答えてくれない。会場で足りなくなりそうなら、
// 環境変数 GITHUB_TOKEN に GitHub のトークン（権限なしでよい）を入れると、1 時間に 5000 回になる。
//
// 材料を集めるのに失敗しても、ログインは止めない（材料なしで進む）。

import { buildProfileHints, githubLogin, toGithubHint, toServiceHints, type GithubHint, type ProfileHints } from "@/lib/profileHints";
import { saveProfileHints } from "@/lib/profileStore";

const GITHUB_TIMEOUT_MS = 2500; // GitHub の返事を待つ時間。これを超えたら、GitHub の材料はあきらめる（ログインを待たせないため）

/** GitHub に、公開プロフィールと、最近さわったリポジトリを聞く。取れなければ null */
async function fetchGithubHint(login: string): Promise<GithubHint | null> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "type-diagnosis-app", // GitHub は、名乗りのないリクエストを受け付けない
  };
  const token = process.env.GITHUB_TOKEN;
  if (token) headers.Authorization = `Bearer ${token}`;

  const get = async (url: string): Promise<unknown> => {
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(GITHUB_TIMEOUT_MS) });
    if (!res.ok) throw new Error(`GitHub の取得に失敗（${res.status}）`);
    return res.json();
  };

  try {
    const base = `https://api.github.com/users/${encodeURIComponent(login)}`;
    const [user, repos] = await Promise.all([
      get(base),
      get(`${base}/repos?sort=pushed&per_page=20`).catch(() => []), // リポジトリが取れなくても、プロフィールだけで進む
    ]);
    return toGithubHint(user, repos);
  } catch (e) {
    console.warn("[profile] GitHub の材料は取れませんでした:", e instanceof Error ? e.message : e);
    return null;
  }
}

/**
 * Discord から届いたユーザー情報と連携サービスの一覧から、材料を集めて保存する。
 * 保存できた材料を返す（このあと、人物メモを作るのに使う）。集められなかったときは null。
 * 失敗しても例外は投げない（ログインを止めないため）。
 */
export async function collectAndSaveProfileHints(discordId: string, user: unknown, connections: unknown): Promise<ProfileHints | null> {
  try {
    const login = githubLogin(toServiceHints(connections));
    const github = login ? await fetchGithubHint(login) : null;
    const hints = buildProfileHints(user, connections, github);
    if (hints) await saveProfileHints(discordId, hints);
    return hints;
  } catch (e) {
    console.error("[profile] 材料を保存できませんでした:", e);
    return null;
  }
}
