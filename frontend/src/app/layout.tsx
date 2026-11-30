import type { Metadata } from "next";
// Fonts ship in npm packages (bundled, no font service at build or run time); the browser loads
// only the subsets a page uses (unicode-range).
import "@fontsource-variable/roboto";
import "@fontsource-variable/roboto-mono";
import { mn } from "@/lib/i18n/mn";
import "./globals.css";

export const metadata: Metadata = {
  title: mn.appName,
  description: mn.appSubtitle,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="mn">
      <body>{children}</body>
    </html>
  );
}
