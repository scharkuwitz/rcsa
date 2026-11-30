import type { Metadata } from "next";
import { Roboto, Roboto_Mono } from "next/font/google";
import { mn } from "@/lib/i18n/mn";
import "./globals.css";

// Self-hosted at build time (no request to Google from the browser).
const roboto = Roboto({
  subsets: ["latin", "cyrillic"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-roboto",
});
const robotoMono = Roboto_Mono({
  subsets: ["latin", "cyrillic"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-roboto-mono",
});

export const metadata: Metadata = {
  title: mn.appName,
  description: mn.appSubtitle,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="mn" className={`${roboto.variable} ${robotoMono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
