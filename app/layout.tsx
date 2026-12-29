import type { Metadata } from "next";
import localFont from "next/font/local";
import type { ReactNode } from "react";
import { appearanceBootstrap } from "./appearance-preferences";
import "./design-tokens.css";
import "./styles.css";

const geist = localFont({ src: "./fonts/geist-latin.woff2", variable: "--font-geist", weight: "100 900", display: "swap" });

export const metadata: Metadata = {
  title: "Ritmo",
  description: "Organize suas tarefas e acompanhe os pontos do dia.",
};

export default function Layout({ children }: { children: ReactNode }) {
  return <html lang="pt-BR" className={geist.variable} suppressHydrationWarning>
    <head><script dangerouslySetInnerHTML={{ __html: appearanceBootstrap }} /></head>
    <body>{children}</body>
  </html>;
}
