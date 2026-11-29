import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Script from "next/script";
import "./globals.css";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AppNav } from "@/components/app-nav";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Ledger Bot – fakturaskanning och bokföring",
  description:
    "Läs fakturor och kvitton, förstå dem med AI och bokför dem direkt i Fortnox, Speedledger, Bookio eller Visma.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="sv">
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        <TooltipProvider>
          <Toaster />
          <div className="flex min-h-screen flex-col md:flex-row">
            <aside className="border-b bg-card md:w-60 md:shrink-0 md:border-b-0 md:border-r">
              <div className="px-4 py-5">
                <p className="font-semibold tracking-tight">Ledger Bot</p>
                <p className="text-xs text-muted-foreground">
                  Faktura in, bokning ut
                </p>
              </div>
              <AppNav />
            </aside>
            <main className="min-w-0 flex-1">{children}</main>
          </div>
        </TooltipProvider>
        {/* WARNING FOR AGENT: DO NOT REMOVE THIS SCRIPT */}
        <Script src="https://cdn.jsdelivr.net/gh/IdeavoAI/ideavo-scripts@latest/scripts/ideavo.min.js" />
      </body>
    </html>
  );
}
