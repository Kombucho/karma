import type { Metadata } from "next";
import { Silkscreen, Press_Start_2P, DM_Mono, Nunito } from "next/font/google";
import SiteFrame from "@/components/SiteFrame";
import "./globals.css";
import "./trading-cards.css";

/**
 * Chrome for the Kombucho stationery skin (Front-end/Karma v3.dc.html): microbar, ink-boxed
 * masthead with the giant wordmark, inverted ticker band, diner-rules footer. Body text is
 * Courier; Silkscreen is the display face for stamps and labels.
 */
const silkscreen = Silkscreen({
  weight: ["400", "700"],
  variable: "--font-silkscreen",
  subsets: ["latin"],
});

/** The card unit uses a second, chunkier pixel face for the score itself. */
const pressStart = Press_Start_2P({
  weight: "400",
  variable: "--font-press",
  subsets: ["latin"],
});

const dmMono = DM_Mono({
  weight: "500",
  variable: "--font-dm",
  subsets: ["latin"],
});

const nunito = Nunito({
  weight: "800",
  variable: "--font-nunito",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "KARMA — wallet receipts, not vibes",
  description:
    "Grade any Solana caller on their real track record. Did copying their buys win, or did they dump on followers? Computed from on-chain history. Not financial advice.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${silkscreen.variable} ${pressStart.variable} ${dmMono.variable} ${nunito.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col bg-background text-foreground">
        <SiteFrame>{children}</SiteFrame>
      </body>
    </html>
  );
}
