import type { Metadata } from "next";
import { Bricolage_Grotesque, Geist, Geist_Mono } from "next/font/google";
import { App } from "@/app/App";
import { Layout } from "@/app/components/Layout";
import "./globals.css";

// Huruf Ritma (SPEC 4.11). next/font mengunduh file font saat build dan
// menyajikannya dari aplikasi sendiri; variabelnya dipakai di theme.css.
// Ketiganya font variabel (tanpa `weight`): berat 400–800 Bricolage dan
// 100–900 Geist ada sungguhan, jadi `font-bold` di komponen lama tidak
// ditebalkan palsu oleh browser. Bricolage memakai sumbu ukuran optik
// (opsz 12–96) seperti papan "Token desain".
const bricolage = Bricolage_Grotesque({
  subsets: ["latin"],
  axes: ["opsz"],
  variable: "--font-bricolage",
  display: "swap",
});

const geist = Geist({
  subsets: ["latin"],
  variable: "--font-geist",
  display: "swap",
});

const geistMono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-geist-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "InsightSphere — AI-Powered Retail ERP",
  description: "Smart Retail & AI Forecasting System — Real-time inventory, demand prediction, and business intelligence.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="id"
      data-scroll-behavior="smooth"
      className={`${bricolage.variable} ${geist.variable} ${geistMono.variable}`}
      suppressHydrationWarning
    >
      <body className="font-sans antialiased">
        <App>
          <Layout>
            {children}
          </Layout>
        </App>
      </body>
    </html>
  );
}
