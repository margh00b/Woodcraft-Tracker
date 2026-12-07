import * as Crypto from "expo-crypto";

export function generateUUID(): string {
  // Works on iOS, Android, and Web over HTTPS or localhost
  if (typeof Crypto.randomUUID === "function") {
    try {
      return Crypto.randomUUID();
    } catch {
      // Fallback if Web Crypto throws in a restricted context
    }
  }

  // Fallback using getRandomValues (works on HTTP / LAN IP testing in browsers)
  const bytes = Crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40; // Version 4
  bytes[8] = (bytes[8] & 0x3f) | 0x80; // Variant 10

  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(
    "",
  );
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
