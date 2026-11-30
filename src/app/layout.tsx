import type { Metadata, Viewport } from "next";
import { Archivo, Public_Sans } from "next/font/google";
import { ConsentBanner } from "../ui/ConsentBanner";
import "../ui/tokens.css";
import "../ui/base.css";

const sans = Public_Sans({ subsets: ["latin"], weight: ["400", "600"], variable: "--font-sans", display: "swap" });
const display = Archivo({ subsets: ["latin"], axes: ["wdth"], variable: "--font-display", display: "swap" });

export const metadata: Metadata = {
  title: "Rexion",
  description: "Rexion warns poultry farmers the evening before a hot day and gives the house its jobs for tonight.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${display.variable}`}>
      <body>
        {children}
        <ConsentBanner />
      </body>
    </html>
  );
}
