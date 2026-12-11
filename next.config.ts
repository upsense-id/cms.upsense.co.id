import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

export default {
  devIndicators: false,
  turbopack: { root: fileURLToPath(new URL(".", import.meta.url)) },
  experimental: { authInterrupts: true },
} satisfies NextConfig;
