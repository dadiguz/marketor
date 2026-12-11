import type { Metadata, Viewport } from "next";
import { Inter, Newsreader } from "next/font/google";
import "./globals.css";
import { Toaster } from "@/components/toaster";

const ui = Inter({ variable: "--font-ui", subsets: ["latin"] });
const title = Newsreader({ variable: "--font-title", subsets: ["latin"], weight: ["400", "500"] });

export const metadata: Metadata = {
  title: "Marketor",
  description: "Posts con la marca de tu empresa, revisados y agendados en un calendario.",
  // Instalada en iPhone o Mac: abre en su propia ventana, con este nombre.
  appleWebApp: { capable: true, title: "Marketor", statusBarStyle: "default" },
};

export const viewport: Viewport = { themeColor: "#f5f3ec" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es" className={`${ui.variable} ${title.variable} antialiased`}>
      <body className="min-h-screen">
        {children}
        <Toaster />
      </body>
    </html>
  );
}
