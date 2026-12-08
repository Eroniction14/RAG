import type { ReactNode } from "react";
import { Titillium_Web } from "next/font/google";

import "./global.css";

const titillium = Titillium_Web({
  subsets: ["latin"],
  weight: ["400", "600", "700"],
  display: "swap",
  variable: "--font-titillium",
});

export const metadata = {
  title: "F1GPT",
  description: "Ask anything about Formula 1",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={titillium.variable}>
      <body>{children}</body>
    </html>
  );
}