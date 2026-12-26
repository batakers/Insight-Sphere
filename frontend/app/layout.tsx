import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Geist, Geist_Mono } from "next/font/google";
import { App } from "@/app/App";
import { Layout } from "@/app/components/Layout";
import { TabTitle } from "@/app/components/TabTitle";
import { COLOR_TOKENS } from "@/app/lib/colors";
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

// Ikon dan manifest Ritma (docs/brand/web/) dipasang lewat konvensi file
// App Router: app/favicon.ico, app/icon.svg, app/apple-icon.png, dan
// app/manifest.webmanifest (ikon PWA di public/).
// Judul tab ditulis TabTitle, karena harus ikut bahasa yang dipilih. Halaman
// tidak memberi `title` di metadata: dua judul membuat browser salah pilih.
export const metadata: Metadata = {
  description: "Kasir, stok, dan laporan untuk toko dengan banyak cabang.",
  applicationName: "Ritma",
};

// Dasar tampilan HP (R2): halaman boleh di-zoom (tanpa user-scalable=no atau
// maximum-scale), isi sampai ke tepi layar berponi (safe area diatur di bar
// atas dan menu), dan keyboard mengecilkan isi, bukan menutupinya. Warna bar
// browser mengikuti bg.page; useThemeColorSync menyamakannya saat tema
// diganti lewat tombol mode gelap.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: COLOR_TOKENS["bg.page"].light },
    { media: "(prefers-color-scheme: dark)", color: COLOR_TOKENS["bg.page"].dark },
  ],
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
          <TabTitle />
          <Layout>
            {children}
          </Layout>
        </App>
      </body>
    </html>
  );
}
