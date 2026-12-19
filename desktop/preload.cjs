const { contextBridge } = require("electron");

contextBridge.exposeInMainWorld("kasvynDesktop", {
  isDesktopApp: true,
  platform: process.platform,
});
