import { Main, Scripts, ScrollViewStyleReset } from "expo-router/html";
export default function RootHTML() {
  return <html lang="en"><head><meta charSet="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" /><meta name="theme-color" content="#5141A5" /><meta name="apple-mobile-web-app-capable" content="yes" /><meta name="apple-mobile-web-app-status-bar-style" content="default" /><link rel="manifest" href="/manifest.json" /></head><body><ScrollViewStyleReset /><Main /><Scripts /></body></html>;
}
