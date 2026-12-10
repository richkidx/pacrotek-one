"use client";
import { ThemeProvider as NextThemes, useTheme } from "next-themes";
import { Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui";
import * as React from "react";

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  return <NextThemes attribute="class" defaultTheme="light" enableSystem={false}>{children}</NextThemes>;
}

export function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  const [m, setM] = React.useState(false);
  React.useEffect(() => setM(true), []);
  return (
    <Button variant="ghost" size="icon" aria-label="Toggle dark mode" onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>
      {m && theme === "dark" ? <Sun /> : <Moon />}
    </Button>
  );
}
