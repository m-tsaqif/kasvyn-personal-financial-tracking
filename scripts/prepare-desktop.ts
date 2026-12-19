import fs from "fs";
import path from "path";
import { validatePackagingAppUrl } from "../src/lib/packaging";

function loadDotEnvLocal() {
  const envPath = path.join(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, "utf-8");
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

function main() {
  loadDotEnvLocal();
  const isDev = process.argv.includes("--dev");
  const rawUrl =
    process.env.KASVYN_APP_URL || (isDev ? "http://localhost:3000" : "");

  const validated = validatePackagingAppUrl(rawUrl, {
    allowHttpLocalhost: isDev,
  });

  const outPath = path.join(process.cwd(), "desktop", "app-config.json");
  fs.writeFileSync(
    outPath,
    JSON.stringify(
      {
        appUrl: validated.url,
        generatedAt: new Date().toISOString(),
        mode: isDev ? "development" : "production",
      },
      null,
      2
    ),
    "utf-8"
  );
  console.log(`Prepared desktop/app-config.json -> ${validated.url}`);
}

main();
