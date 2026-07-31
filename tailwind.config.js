/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./apps/web/**/*.{ts,tsx}", "./packages/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#17202a",
        panel: "#f3f5f1",
        line: "#d7ddd3",
        accent: "#147868",
        warn: "#ad5f00"
      }
    }
  },
  plugins: []
};
