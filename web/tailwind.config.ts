import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./features/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // Base work surfaces — neutral slate canvas and crisp white cards
        surface: {
          DEFAULT: "#F8FAFC",
          canvas: "#F8FAFC",
          raised: "#FFFFFF",
          card: "#FFFFFF",
          sunk: "#F1F5F9",
          border: "#E2E8F0",
        },
        // Dark navy operations palette for sidebars, headers and hero surfaces
        navy: {
          DEFAULT: "#0B1528",
          950: "#070E1B",
          900: "#0B1528",
          850: "#0F1C36",
          800: "#16274A",
          750: "#1B2F59",
          700: "#1E3563",
          600: "#2B477D",
          muted: "#94A3B8",
          line: "rgba(255, 255, 255, 0.08)",
          lineDark: "#1E293B",
        },
        // NWS water blue brand action palette
        primary: {
          DEFAULT: "#1E6DEB",
          50: "#EFF6FF",
          100: "#DBEAFE",
          200: "#BFDBFE",
          300: "#93C5FD",
          400: "#60A5FA",
          500: "#1E6DEB",
          600: "#1658C7",
          700: "#124399",
          800: "#0E3272",
          900: "#0A224D",
        },
        // Warm amber accents for urgent actions / badges
        accent: {
          DEFAULT: "#F59E0B",
          50: "#FFFBEB",
          100: "#FEF3C7",
          200: "#FDE68A",
          300: "#FCD34D",
          400: "#FBBF24",
          500: "#F59E0B",
          600: "#D97706",
          700: "#B45309",
        },
        // High-density neutral text hierarchy
        ink: {
          DEFAULT: "#0F172A",
          muted: "#64748B",
          light: "#94A3B8",
          inverted: "#FFFFFF",
        },
        line: {
          DEFAULT: "#E2E8F0",
          subtle: "#F1F5F9",
          strong: "#CBD5E1",
        },
        neutral: {
          50: "#F8FAFC",
          100: "#F1F5F9",
          200: "#E2E8F0",
          300: "#CBD5E1",
          400: "#94A3B8",
          500: "#64748B",
          600: "#475569",
          700: "#334155",
          800: "#1E293B",
          900: "#0F172A",
        },
        // Role & status tokens matching mockup badges (Available, Pending, On the way)
        status: {
          success: "#16A34A",
          successBg: "#F0FDF4",
          successBorder: "#BBF7D0",
          pending: "#D97706",
          pendingBg: "#FFFBEB",
          pendingBorder: "#FDE68A",
          danger: "#DC2626",
          dangerBg: "#FEF2F2",
          dangerBorder: "#FECACA",
          info: "#0284C7",
          infoBg: "#F0F9FF",
          infoBorder: "#BAE6FD",
        },
      },
      fontFamily: {
        display: ["var(--font-display)", "sans-serif"],
        body: ["var(--font-body)", "sans-serif"],
      },
      borderRadius: {
        none: "0px",
        sm: "4px",
        DEFAULT: "6px",
        md: "6px",
        lg: "8px",
        xl: "10px",
        "2xl": "12px",
        "3xl": "16px",
        full: "9999px",
      },
      boxShadow: {
        subtle: "0 1px 2px 0 rgba(0, 0, 0, 0.05)",
        card: "0 1px 3px 0 rgba(15, 23, 42, 0.06), 0 1px 2px -1px rgba(15, 23, 42, 0.06)",
        cardHover: "0 4px 12px 0 rgba(15, 23, 42, 0.08)",
        nav: "0 1px 2px 0 rgba(15, 23, 42, 0.05)",
        floating: "0 10px 25px -5px rgba(15, 23, 42, 0.1), 0 8px 10px -6px rgba(15, 23, 42, 0.1)",
        focus: "0 0 0 3px rgba(30, 109, 235, 0.2)",
      },
      maxWidth: {
        prose: "70ch",
        page: "80rem",
      },
    },
  },
  plugins: [],
};

export default config;
