import next from "eslint-config-next";

const config = [
  {
    ignores: [
      ".next/**",
      "node_modules/**",
      "public/sw.js",
      "playwright-report/**",
      "test-results/**",
      "next-env.d.ts",
      "*.tmp.mjs",
    ],
  },
  ...next,
  {
    rules: {
      "react-hooks/set-state-in-effect": "off",
      // Full-page navigations are deliberate after auth, payment redirects and table-session changes,
      // so that no client-side cache of the previous identity survives (see docs/decisions.md).
      "@next/next/no-location-assign-relative-destination": "off",
      // Menu photos are already re-encoded/stripped by the media module and served with immutable caching.
      "@next/next/no-img-element": "off",
    },
  },
];
export default config;
