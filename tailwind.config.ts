import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#14213d",
        gold: "#fca311",
        mist: "#edf2f4",
        slate: "#33415c",
        ember: "#bc4749"
      },
      fontFamily: {
        display: ["Georgia", "serif"],
        body: ["'Segoe UI'", "sans-serif"]
      },
      boxShadow: {
        panel: "0 20px 45px rgba(20, 33, 61, 0.12)"
      }
    }
  },
  plugins: []
};

export default config;
