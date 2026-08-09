import type { Metadata } from "next";
import { Fraunces, Hanken_Grotesk } from "next/font/google";
import "./globals.css";
import { CurrencyProvider } from "@/components/CurrencyProvider";
import { ThemeProvider } from "@/components/ThemeProvider";
import Header from "@/components/Header";

const fraunces = Fraunces({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  style: ["normal", "italic"],
  variable: "--font-fraunces",
  display: "swap",
});

const hanken = Hanken_Grotesk({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-hanken",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Net Worth Tracker",
  description: "Self-hosted personal net worth tracker",
  icons: { icon: "/favicon.svg" },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${fraunces.variable} ${hanken.variable}`}>
      <head>
        {/* External, render-blocking script applied before paint to prevent a
            flash of the wrong theme. Kept in /public to avoid inline-script
            hydration escaping and dangerouslySetInnerHTML. Synchronous on
            purpose so it runs before first paint. */}
        {/* eslint-disable-next-line @next/next/no-sync-scripts */}
        <script src="/theme-init.js" />
      </head>
      <body>
        <ThemeProvider>
          <CurrencyProvider>
            <Header />
            <main>{children}</main>
          </CurrencyProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
