import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        ledger: {
          bg: "#F6F7FB",
          surface: "#FFFFFF",
          border: "#E6E8F0",
          violet: "#6558D3",
          "violet-hover": "#5548C2",
          "violet-soft": "#F0EEFC",
          navy: "#131A2E",
          "navy-light": "#1E2843",
          green: "#15803D",
          "green-soft": "#DCFCE7",
          orange: "#C2410C",
          "orange-soft": "#FFEDD5",
          blue: "#1D4ED8",
          "blue-soft": "#DBEAFE",
          text: "#111827",
          muted: "#4B5563",
          subtle: "#6B7280",
        },
      },
      borderRadius: {
        card: "16px",
        control: "12px",
      },
      boxShadow: {
        card: "0 1px 3px rgba(15, 23, 42, 0.04), 0 4px 16px rgba(15, 23, 42, 0.03)",
        modal: "0 20px 50px rgba(15, 23, 42, 0.2)",
      },
      fontFamily: {
        sans: ["var(--font-inter)", "system-ui", "-apple-system", "sans-serif"],
      },
    },
  },
  plugins: [],
};

export default config;
