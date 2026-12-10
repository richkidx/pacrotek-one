import type { Metadata, Viewport } from "next";
import "./globals.css";
import { ThemeProvider } from "@/components/layout/theme";
import { SwRegister } from "@/components/sw-register";

export const metadata: Metadata = {
  title: { default: "PACROTEK ONE", template: "%s · PACROTEK ONE" },
  description: "One Platform. Total Business Control.",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icon.svg", apple: "/icon.svg" },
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
