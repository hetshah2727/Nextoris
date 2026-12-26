import type { Metadata } from "next";
import { Geist_Mono, Inter_Tight } from "next/font/google";
import { MorphingShaderBackground } from "@/components/MorphingShaderBackground";
import "./globals.css";

// Inter Tight: closest free match to the reference grotesk (see globals.css)
const interTight = Inter_Tight({
  variable: "--font-inter-tight",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Nextoris",
  description: "Voice-driven coding agent for your projects",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" data-nextoris-app="" className={`${interTight.variable} ${geistMono.variable} h-full`}>
      <body className="isolate h-full overflow-hidden">
        <MorphingShaderBackground />
        {children}
      </body>
    </html>
  );
}
