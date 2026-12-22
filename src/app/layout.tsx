import { Suspense } from "react";
import type { Metadata, Viewport } from "next";
import { connection } from "next/server";
import { IBM_Plex_Sans_Arabic, Readex_Pro } from "next/font/google";
import "./globals.css";
import { cn } from "@/lib/utils";
import { PwaSetup } from "@/components/pwa/pwa-setup";

const arabic = IBM_Plex_Sans_Arabic({ variable: "--font-arabic", subsets: ["arabic", "latin"], weight: ["400", "600", "700"] });
const display = Readex_Pro({ variable: "--font-display-ar", subsets: ["arabic", "latin"] });

export const metadata: Metadata = {
  title: { default: "iTruckz — نظام الفود ترك", template: "%s · iTruckz" },
  description: "نظام طلبات وكاشير للفود ترك: طلب السيارة، مطبخ لحظي، ويشتغل بدون نت.",
  appleWebApp: { capable: true, title: "iTruckz", statusBarStyle: "default" },
  icons: { apple: "/icons/apple-touch-icon.png" },
};

export const viewport: Viewport = { themeColor: "#08202f", width: "device-width", initialScale: 1 };

// صفحة ثابتة بالكامل (الرئيسية، الشروط) سكربتاتها مكتوبة وقت البناء من غير nonce، والمتصفح بيرفضها.
// الجزء الفاضي ده بيخلّي Next يبعت السكربتات مع كل فتحة بالـ nonce، والصفحة نفسها لسه جاهزة من وقت البناء
async function PerRequest() {
  await connection();
  return null;
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ar" dir="rtl" className={cn("h-full antialiased", arabic.variable, display.variable)}>
      <body className="min-h-full font-sans">
        <PwaSetup />
        {children}
        <Suspense fallback={null}><PerRequest /></Suspense>
      </body>
    </html>
  );
}
