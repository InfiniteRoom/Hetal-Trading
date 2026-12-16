import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { AuthProvider } from "@/components/AuthProvider";
import QueryProvider from "@/components/QueryProvider";
import PWAInstallPrompt from "@/components/PWAInstallPrompt";
import { AppDialogProvider } from "@/components/AppDialogProvider";
import GlobalModalGuard from "@/components/GlobalModalGuard";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const viewport: Viewport = {
  themeColor: "#0B2747",
};

export const metadata: Metadata = {
  metadataBase: new URL("https://hetal-trading.vercel.app"),
  title: "Hetal Trading Co.",
  description: "Hetal Trading Co. — Paints, Water Tanks & Hardware Enterprise Portal",
  manifest: "/manifest.json",
  icons: {
    icon: "/logo-icon.png",
    shortcut: "/logo-icon.png",
    apple: "/logo-icon.png",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Hetal Trading Co.",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="min-h-full flex flex-col bg-[#F4F8FC] text-[#0B2747]" suppressHydrationWarning>
        <QueryProvider>
          <AuthProvider>
            <AppDialogProvider>
              <GlobalModalGuard />
              {children}
              <PWAInstallPrompt />
            </AppDialogProvider>
          </AuthProvider>
        </QueryProvider>
      </body>
    </html>
  );
}
