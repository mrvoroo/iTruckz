import type { Metadata, Viewport } from "next";
import { IBM_Plex_Sans_Arabic, Readex_Pro } from "next/font/google";
import "./globals.css";
import { cn } from "@/lib/utils";
import { PwaSetup } from "@/components/pwa/pwa-setup";

const arabic = IBM_Plex_Sans_Arabic({ variable: "--font-arabic", subsets: ["arabic", "latin"], weight: ["400", "500", "600", "700"] });
const display = Readex_Pro({ variable: "--font-display-ar", subsets: ["arabic", "latin"], weight: ["500", "600", "700"] });

export const metadata: Metadata = {
  title: { default: "iTruckz — نظام الفود ترك", template: "%s · iTruckz" },
  description: "نظام طلبات وكاشير للفود ترك: طلب السيارة، مطبخ لحظي، ويشتغل بدون نت.",
  appleWebApp: { capable: true, title: "iTruckz", statusBarStyle: "default" },
  icons: { apple: "/icons/apple-touch-icon.png" },
};

export const viewport: Viewport = { themeColor: "#0369a1", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ar" dir="rtl" className={cn("h-full antialiased", arabic.variable, display.variable)}>
      <body className="min-h-full font-sans">
        <PwaSetup />
        {children}
      </body>
    </html>
  );
}
