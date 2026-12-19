import type { CapacitorConfig } from "@capacitor/cli";

const rawUrl = (process.env.KASVYN_APP_URL || "https://kasvyn.vercel.app")
  .trim()
  .replace(/\/$/, "");

let hostname = "kasvyn.vercel.app";
let cleartext = false;
try {
  const parsed = new URL(rawUrl);
  hostname = parsed.hostname;
  cleartext = parsed.protocol === "http:";
} catch {
  // use safe defaults
}

const config: CapacitorConfig = {
  appId: "app.kasvyn.finance",
  appName: "Kasvyn",
  webDir: "web-fallback",
  server: {
    url: rawUrl,
    cleartext,
    allowNavigation: [hostname],
    errorPath: "index.html",
  },
  android: {
    allowMixedContent: false,
    captureInput: true,
    backgroundColor: "#F6F7FB",
  },
};

export default config;
