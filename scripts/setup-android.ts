import fs from "fs";
import path from "path";
import { execSync } from "child_process";
import { validatePackagingAppUrl } from "../src/lib/packaging";

const MOBILE_DIR = path.join(process.cwd(), "mobile");
const ANDROID_DIR = path.join(MOBILE_DIR, "android");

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

function run(cmd: string, cwd: string) {
  console.log(`> ${cmd}`);
  execSync(cmd, { cwd, stdio: "inherit", env: process.env });
}

function patchAndroidMainActivityForPersistentCookies() {
  const mainActivityPath = path.join(
    ANDROID_DIR,
    "app",
    "src",
    "main",
    "java",
    "app",
    "kasvyn",
    "finance",
    "MainActivity.java"
  );
  if (!fs.existsSync(mainActivityPath)) return;

  const content = `package app.kasvyn.finance;

import android.os.Bundle;
import android.webkit.CookieManager;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(true);
    }

    @Override
    public void onPause() {
        super.onPause();
        CookieManager.getInstance().flush();
    }
}
`;
  fs.writeFileSync(mainActivityPath, content, "utf-8");
  console.log("Configured persistent WebView CookieManager in MainActivity.java");
}

function patchAndroidBuildGradleForReleaseSigning() {
  const gradlePath = path.join(ANDROID_DIR, "app", "build.gradle");
  if (!fs.existsSync(gradlePath)) return;

  let content = fs.readFileSync(gradlePath, "utf-8");
  if (content.includes("KASVYN_STORE_FILE")) return;

  const signingBlock = `    signingConfigs {
        release {
            if (project.hasProperty('KASVYN_STORE_FILE')) {
                storeFile file(project.property('KASVYN_STORE_FILE'))
                storePassword project.property('KASVYN_STORE_PASSWORD')
                keyAlias project.property('KASVYN_KEY_ALIAS')
                keyPassword project.property('KASVYN_KEY_PASSWORD')
            }
        }
    }
    buildTypes {
        release {
            if (project.hasProperty('KASVYN_STORE_FILE')) {
                signingConfig signingConfigs.release
            }`;

  const updated = content.replace(
    /buildTypes\s*\{\s*release\s*\{/,
    signingBlock
  );
  if (updated !== content) {
    fs.writeFileSync(gradlePath, updated, "utf-8");
    console.log("Configured release signingConfigs in android/app/build.gradle");
  }
}

function copyKasvynIconsToAndroidRes() {
  const srcIcon = path.join(MOBILE_DIR, "assets", "icon.png");
  if (!fs.existsSync(srcIcon)) return;

  const resDir = path.join(ANDROID_DIR, "app", "src", "main", "res");
  const mipmapDirs = [
    "mipmap-mdpi",
    "mipmap-hdpi",
    "mipmap-xhdpi",
    "mipmap-xxhdpi",
    "mipmap-xxxhdpi",
  ];

  for (const dir of mipmapDirs) {
    const targetDir = path.join(resDir, dir);
    if (!fs.existsSync(targetDir)) continue;
    for (const file of [
      "ic_launcher.png",
      "ic_launcher_round.png",
      "ic_launcher_foreground.png",
    ]) {
      fs.copyFileSync(srcIcon, path.join(targetDir, file));
    }
  }
  console.log("Copied Kasvyn launcher icons into Android mipmap resources.");
}

function main() {
  loadDotEnvLocal();
  const args = new Set(process.argv.slice(2));
  const validated = validatePackagingAppUrl(process.env.KASVYN_APP_URL, {
    allowHttpLocalhost: true,
  });
  process.env.KASVYN_APP_URL = validated.url;
  console.log(`Target Kasvyn Android URL: ${validated.url}`);

  if (!fs.existsSync(path.join(MOBILE_DIR, "node_modules"))) {
    run("npm install --no-audit --no-fund", MOBILE_DIR);
  }

  if (args.has("--init") || !fs.existsSync(ANDROID_DIR)) {
    if (!fs.existsSync(ANDROID_DIR)) {
      run("npx cap add android", MOBILE_DIR);
    }
  }

  run("npx cap sync android", MOBILE_DIR);
  patchAndroidMainActivityForPersistentCookies();
  patchAndroidBuildGradleForReleaseSigning();
  copyKasvynIconsToAndroidRes();

  if (args.has("--build")) {
    const gradlew = process.platform === "win32" ? "gradlew.bat" : "./gradlew";
    run(`${gradlew} assembleDebug`, ANDROID_DIR);
    const apkSrc = path.join(
      ANDROID_DIR,
      "app",
      "build",
      "outputs",
      "apk",
      "debug",
      "app-debug.apk"
    );
    const apkDest = path.join(process.cwd(), "Kasvyn-Android.apk");
    if (fs.existsSync(apkSrc)) {
      fs.copyFileSync(apkSrc, apkDest);
      console.log(`Built APK -> ${apkDest}`);
    }
  }
}

main();
