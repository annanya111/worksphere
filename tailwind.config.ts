import type { Config } from "tailwindcss";
import tailwindcssAnimate from "tailwindcss-animate";

const config: Config = {
  darkMode: ["class"],
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        forest: {
          DEFAULT: "#12372A",
          secondary: "#245542",
          light: "#E7F3EC",
        },
        ivory: {
          DEFAULT: "#FAF8EF",
          soft: "#F5F2E6",
        },
        gold: {
          DEFAULT: "#F4CF55",
          soft: "#FEF7DC",
          ink: "#7A5C00",
        },
        ink: {
          DEFAULT: "#24332B",
          secondary: "#78847C",
        },
        line: "#E3E7DC",
        status: {
          todoBg: "#F1F3EE",
          todoInk: "#47554D",
          progressBg: "#FEF7DC",
          progressInk: "#7A5C00",
          reviewBg: "#FDF0E2",
          reviewInk: "#9A4D0C",
          completedBg: "#E7F3EC",
          completedInk: "#1B5E3F",
          overdueBg: "#FBEAEA",
          overdueInk: "#9E2A2B",
        },
      },
      fontFamily: {
        serif: ["'DM Serif Display'", "Georgia", "serif"],
        sans: ["'Inter'", "system-ui", "-apple-system", "sans-serif"],
      },
      boxShadow: {
        card: "0 1px 3px rgba(18, 55, 42, 0.05), 0 1px 2px rgba(18, 55, 42, 0.03)",
        elevated: "0 10px 30px -10px rgba(18, 55, 42, 0.12)",
      },
    },
  },
  plugins: [tailwindcssAnimate],
};

export default config;
