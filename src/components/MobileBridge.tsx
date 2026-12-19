"use client";

import { useEffect } from "react";

interface ListenerHandle {
  remove?: () => void | Promise<void>;
}

interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
  Plugins?: {
    App?: {
      addListener?: (
        event: string,
        cb: (data: { canGoBack?: boolean }) => void
      ) => ListenerHandle | Promise<ListenerHandle> | undefined;
      exitApp?: () => void;
    };
    StatusBar?: {
      setStyle?: (opts: { style: string }) => unknown;
      setBackgroundColor?: (opts: { color: string }) => unknown;
    };
  };
}

export function MobileBridge() {
  useEffect(() => {
    let active = true;
    let handle: ListenerHandle | null = null;

    try {
      const cap = (window as unknown as { Capacitor?: CapacitorGlobal })
        .Capacitor;
      if (!cap || typeof cap.isNativePlatform !== "function") return;
      if (!cap.isNativePlatform()) return;

      // Style native Android status bar safely (handles both sync & async plugin returns)
      const statusBar = cap.Plugins?.StatusBar;
      if (statusBar && typeof statusBar.setBackgroundColor === "function") {
        Promise.resolve(
          statusBar.setBackgroundColor({ color: "#FFFFFF" })
        ).catch(() => {});
      }
      if (statusBar && typeof statusBar.setStyle === "function") {
        Promise.resolve(statusBar.setStyle({ style: "LIGHT" })).catch(() => {});
      }

      const appPlugin = cap.Plugins?.App;
      if (appPlugin && typeof appPlugin.addListener === "function") {
        const result = appPlugin.addListener("backButton", (data) => {
          try {
            if (data?.canGoBack && window.history.length > 1) {
              window.history.back();
            } else if (typeof appPlugin.exitApp === "function") {
              appPlugin.exitApp();
            }
          } catch {
            // ignore navigation errors
          }
        });

        Promise.resolve(result)
          .then((resolved) => {
            if (!active) {
              try {
                resolved?.remove?.();
              } catch {
                // ignore
              }
              return;
            }
            if (resolved && typeof resolved.remove === "function") {
              handle = resolved;
            }
          })
          .catch(() => {});
      }
    } catch {
      // Never crash the web UI if a native Capacitor bridge call fails
    }

    return () => {
      active = false;
      try {
        handle?.remove?.();
      } catch {
        // ignore
      }
    };
  }, []);

  return null;
}
