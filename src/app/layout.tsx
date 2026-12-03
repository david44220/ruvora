import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { LocaleProvider } from "@/i18n/provider";
import { ToastProvider } from "@/components/toast";
import "./globals.css";
import { messages } from "@/i18n/messages";
const origin = process.env.PUBLIC_SITE_URL || "http://localhost:3000";
export const viewport: Viewport = {
  themeColor: "#0b0a09",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};
export async function generateMetadata(): Promise<Metadata> {
  const locale = (await cookies()).get("ruvora_locale")?.value === "fr" ? "fr" : "en";
  const m = messages[locale];
  return {
    metadataBase: new URL(origin),
    title: { default: m.p2SiteTitle, template: "%s · Ruvora" },
    description: m.p2SiteDescription,
    alternates: { canonical: "/" },
    openGraph: {
      type: "website",
      siteName: "Ruvora",
      title: m.p2SiteTitle,
      description: m.p2SiteDescription,
      images: [{ url: "/assets/share/ruvora-home.webp", width: 1200, height: 630 }],
    },
    twitter: { card: "summary_large_image" },
    icons: {
      icon: "/favicon.svg",
      apple: "/assets/pwa/apple-touch-icon.png",
    },
    appleWebApp: {
      capable: true,
      title: "Ruvora",
      statusBarStyle: "black-translucent",
    },
    robots:
      process.env.APP_ENV === "production"
        ? { index: true, follow: true }
        : { index: false, follow: false },
  };
}
export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = (await cookies()).get("ruvora_locale")?.value === "fr" ? "fr" : "en";
  return (
    <html lang={locale}>
      <body>
        <LocaleProvider initialLocale={locale}>
          <ToastProvider>
            <a className="skip-link" href="#main">
              {messages[locale].skipContent}
            </a>
            {children}
          </ToastProvider>
        </LocaleProvider>
      </body>
    </html>
  );
}
