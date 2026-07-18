import type { Metadata } from "next";

import "@/app/globals.css";
import { AppProviders } from "@/components/AppProviders";

export const metadata: Metadata = {
  title: "Locksmith Dashboard",
  description: "Distributed lock coordination demo with RBAC, dashboard, and concurrency simulation."
};

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
