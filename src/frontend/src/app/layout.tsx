import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import { QueryProvider } from "@/lib/query-provider";
import "@/styles/tokens.css";
import "@/styles/labelx.css";
import "./globals.css";
import { AuthProvider } from "@/lib/auth/auth-context";
import { I18nProvider } from "@/lib/i18n/I18nProvider";
import { getServerLocale } from "@/lib/i18n/server";
import { translateFor } from "@/lib/i18n/translate";

// Design System LabelX: Inter cho mọi chữ, JetBrains Mono chỉ cho ID.
const inter = Inter({ variable: "--font-inter", subsets: ["latin", "vietnamese"] });
const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
  weight: "500",
});

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getServerLocale();
  return { title: "LabelX", description: translateFor(locale, "common.app.description") };
}

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const locale = await getServerLocale();
  return (
    <html lang={locale} className={`${inter.variable} ${jetbrainsMono.variable}`}>
      <body className="lx">
        <I18nProvider locale={locale}>
          <QueryProvider>
            <AuthProvider>{children}</AuthProvider>
          </QueryProvider>
        </I18nProvider>
      </body>
    </html>
  );
}
