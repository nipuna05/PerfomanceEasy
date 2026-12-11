import path from "path";
import { fileURLToPath } from "url";

const here = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: { serverComponentsExternalPackages: ["playwright", "undici"] },
  async rewrites() {
    return [{ source: "/welcome", destination: "/welcome/index.html" }];
  },
  webpack(config) {
    config.resolve.alias["@"] = path.join(here, "src");
    return config;
  },
};
export default nextConfig;
