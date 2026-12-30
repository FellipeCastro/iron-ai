import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque } from "next/font/google";
import Script from "next/script";
import { Suspense } from "react";
import { ClerkProvider } from "@clerk/nextjs";
import { ptBR } from "@clerk/localizations";
import { DASHBOARD_URL, SIGN_IN_URL, SIGN_UP_URL } from "@/lib/routes";
import { clerkAppearance } from "@/lib/clerk-appearance";
import { siteUrl } from "@/lib/env";
import { Analytics } from "@vercel/analytics/next";
import { ThemeSync } from "@/components/theme/theme-sync";
import { Toaster } from "@/components/ui/sonner";
import { HEAD_THEME_SCRIPT, THEME_COLOR } from "@/lib/theme";
import "./globals.css";

// Same typeface as design/landing-page-example.png.
const brandFont = Bricolage_Grotesque({
  variable: "--font-brand",
  subsets: ["latin"],
});

// Primary query: "registrar treino no Telegram". Keep it at the front of the title and description.
const title = "Registre seu treino no Telegram e evolua a carga | Iron AI";
const description =
  "Registre seu treino no Telegram mandando mensagem: o Iron AI salva as séries, calcula a meta da próxima (6 a 12 reps) e mostra sua evolução em gráficos.";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: {
    default: title,
    template: "%s | Iron AI",
  },
  description,
  applicationName: "Iron AI",
  keywords: [
    "registrar treino no Telegram",
    "app de treino",
    "registrar treino",
    "diário de treino",
    "progressão de carga",
    "treino de musculação",
    "assistente de treino com IA",
    "bot de treino Telegram",
    "gráfico de evolução na academia",
  ],
  authors: [{ name: "Iron AI" }],
  creator: "Iron AI",
  openGraph: {
    type: "website",
    locale: "pt_BR",
    siteName: "Iron AI",
    title,
    description,
  },
  twitter: {
    card: "summary_large_image",
    title,
    description,
  },
  verification: { google: process.env.GOOGLE_SITE_VERIFICATION },
  robots: { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large" } },
};

// ptBR has no text for this placeholder and Clerk falls back to English.
const localization = { ...ptBR, formFieldInputPlaceholder__signUpPassword: "Crie uma senha" };

export const viewport: Viewport = {
  // Without "cover", iOS reports every env(safe-area-inset-*) as 0.
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: THEME_COLOR.light },
    { media: "(prefers-color-scheme: dark)", color: THEME_COLOR.dark },
  ],
};

/**
 * Root layout shared by every route: sets the pt-BR document shell, loads the brand font,
 * injects Google Analytics (when `GOOGLE_ANALYTICS_ID` is set) and wraps the app in Clerk.
 */
export default function RootLayout({ children }: LayoutProps<"/">) {
  const gaId = process.env.GOOGLE_ANALYTICS_ID;
  return (
    // HEAD_THEME_SCRIPT adds the `dark` class (app pages only) before React hydrates, hence suppressHydrationWarning.
    <html lang="pt-BR" className={`${brandFont.variable} ${brandFont.className} h-full antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: HEAD_THEME_SCRIPT }} />
      </head>
      {/* Browser extensions (ColorZilla's cz-shortcut-listen, Grammarly, ...) add attributes to <body> before React
          hydrates. This only silences attribute mismatches on this one element, not in its children. */}
      <body className="min-h-full flex flex-col" suppressHydrationWarning>
        {gaId && (
          <>
            <Script src={`https://www.googletagmanager.com/gtag/js?id=${gaId}`} strategy="afterInteractive" />
            <Script id="ga-init" strategy="afterInteractive">
              {`window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
gtag('js', new Date());
gtag('config', '${gaId}');`}
            </Script>
          </>
        )}
        <ClerkProvider
          localization={localization}
          appearance={clerkAppearance}
          signInUrl={SIGN_IN_URL}
          signUpUrl={SIGN_UP_URL}
          signInFallbackRedirectUrl={DASHBOARD_URL}
          signUpFallbackRedirectUrl={DASHBOARD_URL}
        >
          {children}
        </ClerkProvider>
        <Suspense fallback={null}>
          <ThemeSync />
        </Suspense>
        <Toaster />
        <Analytics />
      </body>
    </html>
  );
}
