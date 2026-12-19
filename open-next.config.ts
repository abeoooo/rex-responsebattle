// このファイルは何をするか：
// Next.js を Cloudflare で動かすためのアダプター（@opennextjs/cloudflare）の設定。
// 先に作っておいた画面（静的なページ）を、Cloudflare の静的ファイル置き場から返すようにしている。

import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import staticAssetsIncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/static-assets-incremental-cache";

export default defineCloudflareConfig({
  incrementalCache: staticAssetsIncrementalCache,
});
