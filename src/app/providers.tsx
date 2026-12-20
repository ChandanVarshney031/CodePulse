"use client";

import { useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ReactQueryDevtools } from "@tanstack/react-query-devtools";
import { ThemeProvider } from "@/components/theme-provider";
import { ThemeFavicon } from "@/components/layout/theme-favicon";
import { ColorVisionSync } from "@/components/theme/color-vision-sync";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "sonner";
import { LocalizationProvider } from "@/components/layout/language-selector";

export function Providers({
  children,
  nonce,
}: {
  children: React.ReactNode;
  nonce?: string;
}) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 60 * 1000,
            refetchOnWindowFocus: false,
          },
        },
      })
  );

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider
        attribute="class"
        defaultTheme="dark"
        enableSystem
        disableTransitionOnChange
        nonce={nonce}
      >
        <ThemeFavicon />
        <ColorVisionSync />
        <LocalizationProvider>
          <TooltipProvider delay={0}>
            {children}
          </TooltipProvider>
        </LocalizationProvider>
        <Toaster
          theme="dark"
          position="bottom-right"
          richColors
          toastOptions={{
            style: {
              background: "oklch(0.18 0.015 260 / 90%)",
              backdropFilter: "blur(20px)",
              border: "1px solid oklch(1 0 0 / 8%)",
              color: "oklch(0.95 0 0)",
            },
          }}
        />
      </ThemeProvider>
      <ReactQueryDevtools initialIsOpen={false} />
    </QueryClientProvider>
  );
}
