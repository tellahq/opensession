import path from "node:path";
import type { NextConfig } from "next";

const config: NextConfig = {
  allowedDevOrigins: ["michael.taila5d766.ts.net"],
  turbopack: {
    // The preview imports the production web client from this monorepo.
    root: path.resolve(__dirname, "../../.."),
    rules: {
      "*.{ts,tsx}": {
        condition: {
          path: /opensession-server\/src\/frontend\//,
          content: /@stylexjs\/stylex/,
        },
        loaders: [path.resolve(__dirname, "stylex-loader.cjs")],
      },
    },
  },
  async rewrites() {
    return [{ source: "/product-demo.html", destination: "/product-demo" }];
  },
};

export default config;
