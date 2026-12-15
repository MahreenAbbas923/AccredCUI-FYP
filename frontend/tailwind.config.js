/** @type {import('tailwindcss').Config} */
const config = {
  content: ["./src/**/*.{js,jsx,mdx}"],
  theme: {
    extend: {
      colors: {
        navy: {
          DEFAULT: "#132B50",
          dark: "#0E2140",
        },
        brand: {
          DEFAULT: "#174FA8",
          dark: "#123F86",
          light: "#EAF1FC",
          accent: "#174FA8",
        },
        canvas: "#F5F7FB",
      },
      fontSize: {
        sm: ["0.8125rem", "1.25rem"],
      },
      fontFamily: {
        sans: ["var(--font-inter)", "Inter", "Arial", "Helvetica", "sans-serif"],
      },
      boxShadow: {
        card: "0 1px 2px rgba(19, 43, 80, 0.04), 0 4px 14px rgba(19, 43, 80, 0.05)",
        raised: "0 2px 4px rgba(19, 43, 80, 0.05), 0 8px 22px rgba(19, 43, 80, 0.10)",
        pop: "0 12px 32px rgba(19, 43, 80, 0.16)",
      },
    },
  },
  plugins: [],
};

export default config;
