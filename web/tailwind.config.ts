import type { Config } from "tailwindcss";

// Tokens from juanton-dev-portfolio's globals.css (neo-brutalist editorial: ink, paper, coral accent).
export default {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "var(--ink)",
        paper: "var(--paper)",
        stone: "var(--stone)",
        muted: "var(--muted)",
        graphite: "var(--graphite)",
        accent: "var(--accent)",
        "accent-hover": "var(--accent-hover)",
        "on-accent": "var(--on-accent)",
      },
      fontFamily: {
        display: ["var(--font-display)", "system-ui", "sans-serif"],
        body: ["var(--font-body)", "Georgia", "serif"],
        mono: ["var(--font-mono)", "ui-monospace", "monospace"],
      },
      boxShadow: {
        brutal: "4px 4px 0 var(--shadow)",
        "brutal-lg": "8px 8px 0 var(--shadow)",
      },
      maxWidth: { container: "1200px" },
    },
  },
  plugins: [],
} satisfies Config;
