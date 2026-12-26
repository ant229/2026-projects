import type { Metadata, Viewport } from "next";
import "@fontsource-variable/archivo/wdth.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Touchpad: search 200 breaststroke times",
  description: "Ask a question in plain English and get men's 200 breaststroke times in Virginia.",
};

export const viewport: Viewport = { themeColor: "#1169ac" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
