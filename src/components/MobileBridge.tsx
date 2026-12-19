"use client";

import { useEffect } from "react";

interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
  Plugins?: {
    App?: {
      addListener?: (
        event: string,
        cb: (data: { canGoBack?: boolean }) => void
      ) => Promise<{ remove: () => void }>;
      exitApp?: () => void;
    };
    StatusBar?: {
      setStyle?: (opts: { style: string }) => Promise<void>;
      setBackgroundColor?: (opts: { color: string }) => Promise<void>;
    };
  };
}

export function MobileBridge() {
  useEffect(() => {
    const cap = (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor;
    if (!cap?.isNativePlatform?.()) return;

    // Style native Android status bar to harmonize with Kasvyn top bar
    cap.Plugins?.StatusBar?.setBackgroundColor?.({ color: "#FFFFFF" }).catch(
      () => {}
    );
    cap.Plugins?.StatusBar?.setStyle?.({ style: "LIGHT" }).catch(() => {});

    let handle: { remove: () => void } | null = null;
    cap.Plugins?.App?.addListener?.("backButton", ({ canGoBack }) => {
      if (canGoBack && window.history.length > 1) {
        window.history.back();
      } else {
        cap.Plugins?.App?.exitApp?.();
      }
    })
      .then((h) => {
        handle = h;
      })
      .catch(() => {});

    return () => {
      handle?.remove();
    };
  }, []);

  return null;
}
