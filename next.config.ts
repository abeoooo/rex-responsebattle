import type { NextConfig } from "next";
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;

// `npm run dev` のときも、Cloudflare のデータベース（お試し用）を使えるようにする。
// PC の中に自動で作られるので、Cloudflare のアカウントは要らない
initOpenNextCloudflareForDev();
