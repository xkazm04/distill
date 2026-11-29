/// <reference types="vitest/config" />
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { guideLibrary } from "../../scripts/guides/library.mjs";
import { extensionIdFromKey } from "../../scripts/extension-id.mjs";

// The App Check DEBUG token is a bypass credential: anyone holding it passes App Check. Vite inlines every VITE_* value
// it sees, so a production build of the hosted web app blanks it explicitly (the web app uses reCAPTCHA Enterprise).
// `npm run check:dist` fails the deploy if the token's value ever appears in apps/web/dist.
// Tests are hermetic: in test mode no .env is read (envDir points at this package, which has none), so a checkout with
// a real Firebase config runs the same code paths as CI and the builders' worktrees. Found 2026-11-17: 8 tests passed in
// worktrees and failed in the main checkout, which has a .env.
// The guide library (guides/README.md) is served as one file of the app, guides/library.json. Draft guides are in it
// only on the dev server with VITE_GUIDE_DRAFTS=1: a build (what is deployed) never carries a draft.
// signin.html is a second page: the hosted Google sign-in the extension frames (src/signin.ts). It answers only the
// extension whose id the manifest key gives, built in as VITE_DISTILL_EXTENSION_ID.
const manifest = JSON.parse(readFileSync(new URL("../extension/public/manifest.json", import.meta.url), "utf8")) as { key: string };
export const DISTILL_EXTENSION_ID = extensionIdFromKey(manifest.key);
export default defineConfig(({ command, mode }) => {
  const envDir = mode === "test" ? "." : "../..";
  const drafts = command === "serve" && mode !== "test" && loadEnv(mode, envDir, "VITE_").VITE_GUIDE_DRAFTS === "1";
  return {
    plugins: [react(), guideLibrary({ as: "asset", drafts })],
    envDir,
    base: "./",
    define: {
      ...(command === "build" ? { "import.meta.env.VITE_APPCHECK_DEBUG_TOKEN": JSON.stringify("") } : {}),
      "import.meta.env.VITE_GUIDE_DRAFTS": JSON.stringify(drafts ? "1" : ""),
      "import.meta.env.VITE_DISTILL_EXTENSION_ID": JSON.stringify(DISTILL_EXTENSION_ID),
    },
    server: { port: 5181, strictPort: true },
    build: {
      target: "es2022",
      sourcemap: false,
      rollupOptions: { input: { index: fileURLToPath(new URL("index.html", import.meta.url)), signin: fileURLToPath(new URL("signin.html", import.meta.url)) } },
    },
    test: { environment: "happy-dom", include: ["src/**/*.test.ts", "src/**/*.test.tsx"] },
  };
});
