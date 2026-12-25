import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  lstatSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { dirname } from "node:path";
const root = mkdtempSync(".deploy-");
const files = execFileSync(
  "git",
  ["ls-files", "-z", "--cached", "--others", "--exclude-standard"],
  { encoding: "utf8" },
).split("\0");
const allow =
  /^(?:(?:apps\/(?:server\/src|web\/app)|packages\/(?:contracts|db))\/[\w/.[\]-]+\.(?:tsx?|css)|(?:apps\/(?:web|server)|packages\/(?:contracts|db))\/package.json|apps\/web\/(?:postcss\.config\.mjs|tsconfig\.json)|package\.json|pnpm-(?:lock|workspace)\.yaml|tsconfig\.json|apps\/(?:web|server)\/vercel\.json)$/;
for (const file of files.filter((f) => allow.test(f))) {
  if (
    file === "apps/server/src/server.ts" ||
    /^packages\/db\/(run|seed|data|validate)\.ts$/.test(file)
  )
    continue;
  if (
    file
      .split("/")
      .some(
        (part, i, parts) =>
          part.startsWith(".") ||
          lstatSync(parts.slice(0, i + 1).join("/")).isSymbolicLink(),
      ) ||
    !lstatSync(file).isFile()
  )
    throw Error("Unexpected file type");
  const content = readFileSync(file, "utf8");
  if (
    /gsk_[a-z0-9]{20,}|vcp_[a-z0-9]{20,}|AIza[\w-]{35}|postgres(?:ql)?:\/\/[^\s]+@|-----BEGIN .*PRIVATE KEY|\/Users\/|Bearer [\w-]{32}/i.test(
      content,
    )
  )
    throw Error("Review " + file);
  for (const service of ["twiggy-genie-api", "twiggy-genie-web"]) {
    if (
      (service === "twiggy-genie-api" && file.startsWith("apps/web/")) ||
      (service === "twiggy-genie-web" &&
        file.startsWith("apps/server/") &&
        ![
          "apps/server/src/genie/state.ts",
          "apps/server/src/mcp/contracts.ts",
          "apps/server/package.json",
        ].includes(file))
    )
      continue;
    const path = root + "/" + service + "/" + file;
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content);
  }
}
for (const [service, name] of [
  ["twiggy-genie-web", ".vercelignore"],
  ["twiggy-genie-api", ".vercelignore"],
]) {
  writeFileSync(
    root + "/" + service + "/" + name,
    "**/.env*\n**/.vercel/**\n**/.eval-runs/**\n**/.local-postgres/**\n**/.git/**\n**/node_modules/**\n**/.next/**\n**/dist/**\n**/data/**\n**/*.log\n**/*.tsbuildinfo\n",
  );
}
console.log(root);
