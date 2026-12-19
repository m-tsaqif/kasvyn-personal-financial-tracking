const { app, BrowserWindow, shell, session } = require("electron");
const path = require("path");
const fs = require("fs");

const CONFIG_PATH = path.join(__dirname, "app-config.json");
const WINDOW_STATE_PATH = path.join(app.getPath("userData"), "window-state.json");

function loadAppUrl() {
  if (process.env.KASVYN_APP_URL) {
    return process.env.KASVYN_APP_URL.trim().replace(/\/$/, "");
  }
  try {
    const raw = fs.readFileSync(CONFIG_PATH, "utf-8");
    const parsed = JSON.parse(raw);
    if (parsed.appUrl) return String(parsed.appUrl).trim().replace(/\/$/, "");
  } catch {
    // fallback below
  }
  return "http://localhost:3000";
}

function loadWindowState() {
  try {
    const raw = fs.readFileSync(WINDOW_STATE_PATH, "utf-8");
    const state = JSON.parse(raw);
    return {
      width: Math.max(960, Number(state.width) || 1280),
      height: Math.max(640, Number(state.height) || 840),
      isMaximized: Boolean(state.isMaximized),
    };
  } catch {
    return { width: 1280, height: 840, isMaximized: false };
  }
}

function saveWindowState(win) {
  try {
    const isMaximized = win.isMaximized();
    const bounds = win.getNormalBounds();
    fs.writeFileSync(
      WINDOW_STATE_PATH,
      JSON.stringify({
        width: bounds.width,
        height: bounds.height,
        isMaximized,
      }),
      "utf-8"
    );
  } catch {
    // ignore
  }
}

function createMainWindow() {
  const appUrl = loadAppUrl();
  let appOrigin = "";
  try {
    appOrigin = new URL(appUrl).origin;
  } catch {
    appOrigin = "http://localhost:3000";
  }

  const saved = loadWindowState();
  const win = new BrowserWindow({
    width: saved.width,
    height: saved.height,
    minWidth: 400,
    minHeight: 600,
    title: "Kasvyn — Personal Financial Dashboard",
    backgroundColor: "#F6F7FB",
    autoHideMenuBar: true,
    icon: path.join(__dirname, "assets", "icon.ico"),
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      partition: "persist:kasvyn",
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  if (saved.isMaximized) {
    win.maximize();
  }

  win.on("close", () => saveWindowState(win));

  // Open external links (e.g., Google Drive folder) in default OS browser
  win.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const targetOrigin = new URL(url).origin;
      if (targetOrigin !== appOrigin) {
        shell.openExternal(url);
        return { action: "deny" };
      }
    } catch {
      return { action: "deny" };
    }
    return { action: "allow" };
  });

  win.webContents.on("will-navigate", (event, url) => {
    try {
      const targetOrigin = new URL(url).origin;
      if (targetOrigin !== appOrigin && !url.startsWith("file://")) {
        event.preventDefault();
        shell.openExternal(url);
      }
    } catch {
      event.preventDefault();
    }
  });

  win.webContents.on("did-fail-load", (_event, errorCode, _desc, validatedUrl) => {
    if (errorCode === -3) return; // Aborted navigation (normal redirects)
    if (validatedUrl && validatedUrl.startsWith("file://")) return;
    const offlineFile = path.join(__dirname, "offline.html");
    win.loadFile(offlineFile, { query: { url: appUrl } });
  });

  win.loadURL(appUrl);
}

app.whenReady().then(() => {
  session.fromPartition("persist:kasvyn");
  createMainWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
