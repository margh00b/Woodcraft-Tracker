/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./src/**/*.{js,jsx,ts,tsx}", "./app/**/*.{js,jsx,ts,tsx}"],
  presets: [require("nativewind/preset")],
  darkMode: "class",
  theme: {
    extend: {
      fontFamily: {
        sans: ["Quicksand_400Regular"],
      },
      colors: {
        primary: {
          50: "#F5F2FF",
          100: "#EAE4FF",
          200: "#D5C9FF",
          300: "#B9A7FF",
          400: "#927AF2",
          500: "#6654D9",
          600: "#5141A5",
          700: "#403285",
          800: "#302665",
          900: "#211A48",
        },
        ink: {
          50: "#F8F8FC",
          100: "#F1F1F7",
          200: "#E6E5EF",
          300: "#D3D1E0",
          400: "#A6A3BB",
          500: "#85849A",
          600: "#68677D",
          700: "#49475F",
          800: "#302D4B",
          900: "#17152D",
        },
        surface: {
          DEFAULT: "#FFFFFF",
          muted: "#F8F7FC",
          subtle: "#F1F1F7",
        },
        success: {
          50: "#ECFDF5",
          100: "#D1FAE5",
          600: "#059669",
          700: "#047857",
        },
        warning: {
          50: "#FFFBEB",
          100: "#FEF3C7",
          700: "#B45309",
        },
        danger: {
          50: "#FFF1F2",
          100: "#FFE4E6",
          600: "#E11D48",
          700: "#BE123C",
        },
      },
      borderRadius: {
        card: "20px",
        control: "12px",
      },
      boxShadow: {
        card: "0 8px 28px rgba(35, 27, 83, 0.06)",
        elevated: "0 14px 38px rgba(35, 27, 83, 0.10)",
      },
    },
  },
  plugins: [],
};
