import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "Streambuddy",
  description: "Netflix, Disney+, Prime Video and Apple TV in one catalog.",
  appleWebApp: { capable: true, title: "Streambuddy", statusBarStyle: "black-translucent" },
  icons: { icon: "/icon-192.png", apple: "/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  themeColor: "#141a2a",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-dvh antialiased">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded focus:bg-dusk focus:px-3 focus:py-2">
          Skip to content
        </a>
        <header className="sticky top-0 z-30 border-b border-line/70 bg-night/90 backdrop-blur pt-[env(safe-area-inset-top)]">
          <nav className="mx-auto flex max-w-[1500px] items-center gap-4 px-4 py-3 sm:gap-6 sm:px-6" aria-label="Main">
            <Link href="/" className="billing text-xl font-bold tracking-tight text-paper sm:text-2xl">
              Streambuddy
            </Link>
            <div className="ml-auto flex items-center gap-3 text-sm sm:gap-5">
              <Link href="/?status=favorites" className="text-mute hover:text-paper">
                Favorites
              </Link>
              <Link href="/?status=watchlist" className="text-mute hover:text-paper">
                Watchlist
              </Link>
              <Link href="/settings" className="text-mute hover:text-paper">
                Settings
              </Link>
            </div>
          </nav>
        </header>
        <main id="main" className="mx-auto max-w-[1500px] px-4 pb-16 pt-6 sm:px-6">
          {children}
        </main>
        <footer className="mx-auto max-w-[1500px] px-4 pb-10 text-xs leading-relaxed text-mute sm:px-6">
          <p>
            Availability, links and scores from JustWatch. IMDb ratings refreshed from the IMDb non-commercial
            datasets. For private use only.
          </p>
        </footer>
      </body>
    </html>
  );
}
