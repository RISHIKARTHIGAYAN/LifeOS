import type { Metadata, Viewport } from "next";
import { PwaManager } from "@/components/pwa/PwaManager";
import "./globals.css";

export const metadata: Metadata = {
  title: "LifeOS — Your life. Organised. Automatically.",
  description:
    "Personal operations platform for bills, documents, tasks, reminders, and upcoming responsibilities.",
  manifest: "/manifest.json",
  icons: {
    icon: [{ url: "/icons/icon-192.svg", type: "image/svg+xml" }],
    shortcut: "/icons/icon-192.svg",
    apple: "/icons/icon-192.svg",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "LifeOS",
  },
};

export const viewport: Viewport = {
  themeColor: "#0f172a",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen font-sans antialiased">
        {children}
        <PwaManager />
      </body>
    </html>
  );
}
