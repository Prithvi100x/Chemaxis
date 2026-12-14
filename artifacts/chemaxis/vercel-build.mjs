// Vercel build for the full app: the Vite frontend as static files and the
// Express API as one Vercel Function at /api, both on the same domain.
// Writes the Build Output API layout (.vercel/output), which Vercel deploys as is.
import { execSync } from "node:child_process";
import { cp, mkdir, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const frontendDir = path.dirname(fileURLToPath(import.meta.url));
const apiDir = path.resolve(frontendDir, "../api-server");
const outDir = path.join(frontendDir, ".vercel/output");
const funcDir = path.join(outDir, "functions/api.func");

await rm(outDir, { recursive: true, force: true });

// The API is served from the same origin, so the frontend calls relative /api paths.
execSync("pnpm run build", {
  cwd: frontendDir,
  stdio: "inherit",
  env: { ...process.env, VITE_API_URL: "" },
});
await cp(path.join(frontendDir, "dist/public"), path.join(outDir, "static"), { recursive: true });

const apiRequire = createRequire(path.join(apiDir, "package.json"));
const { build } = apiRequire("esbuild");
await build({
  entryPoints: [path.join(apiDir, "src/vercel.ts")],
  outfile: path.join(funcDir, "index.mjs"),
  platform: "node",
  target: "node22",
  bundle: true,
  format: "esm",
  logLevel: "info",
  external: ["*.node", "pino-pretty", "mongodb-client-encryption", "kerberos", "snappy", "@mongodb-js/zstd", "gcp-metadata", "socks", "aws4"],
  banner: {
    js: `import { createRequire as __bannerCrReq } from 'node:module';
import __bannerPath from 'node:path';
import __bannerUrl from 'node:url';
globalThis.require = __bannerCrReq(import.meta.url);
globalThis.__filename = __bannerUrl.fileURLToPath(import.meta.url);
globalThis.__dirname = __bannerPath.dirname(globalThis.__filename);`,
  },
});

// pdfkit reads its built-in font metrics from __dirname/data at runtime.
const pdfkitDir = path.dirname(apiRequire.resolve("pdfkit/package.json"));
await cp(path.join(pdfkitDir, "js/data"), path.join(funcDir, "data"), { recursive: true });

await writeFile(path.join(funcDir, "package.json"), JSON.stringify({ type: "module" }));
await writeFile(
  path.join(funcDir, ".vc-config.json"),
  JSON.stringify({
    runtime: "nodejs22.x",
    handler: "index.mjs",
    launcherType: "Nodejs",
    shouldAddHelpers: false,
    // Report generation keeps running after the response (see lib/background.ts)
    // and takes about a minute, so allow the platform maximum.
    maxDuration: 300,
  }, null, 2),
);

await writeFile(
  path.join(outDir, "config.json"),
  JSON.stringify({
    version: 3,
    routes: [
      { src: "^/assets/(.*)$", headers: { "cache-control": "public, max-age=31536000, immutable" }, continue: true },
      { handle: "filesystem" },
      { src: "^/api(?:/.*)?$", dest: "/api" },
      { src: "^/(.*)$", dest: "/index.html" },
    ],
  }, null, 2),
);

console.log("Vercel output written to", outDir);
