import type { Metadata, Viewport } from "next";
import "./globals.css";
import { ThemeProvider } from "@/components/layout/theme";
import { SwRegister } from "@/components/sw-register";

export const metadata: Metadata = {
  title: { default: "PACROTEK ONE", template: "%s · PACROTEK ONE" },
  description: "One Platform. Total Business Control.",
  manifest: "/manifest.webmanifest",
  icons: { icon: [{ url: "/brand/favicon-48.png", sizes: "48x48", type: "image/png" }, { url: "/brand/icon-192.png", sizes: "192x192", type: "image/png" }], apple: "/brand/apple-icon.png" },
};
export const viewport: Viewport = { themeColor: "#0B1F3A", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-JM" suppressHydrationWarning>
      <body>
        <ThemeProvider>{children}</ThemeProvider>
        <SwRegister />
      </body>
    </html>
  );
}
