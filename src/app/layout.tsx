import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "RCSA",
  description: "Risk and Control Self-Assessment",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="mn">
      <body>{children}</body>
    </html>
  );
}
