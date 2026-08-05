import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import "./globals.css";
import { ActiveJobsIndicator } from "@/components/ActiveJobsIndicator";
import { UIModeToggle } from "@/components/UIModeToggle";

/**
 * Applies the persisted UI mode before first paint (no flash) and honors a
 * ?ui=hivis|compact query override, which is persisted for future visits.
 * High visibility is the default; only an explicit "compact" choice opts out.
 */
const UI_MODE_BOOT_SCRIPT = `
var nbMode = null;
try {
  var q = new URLSearchParams(location.search).get("ui");
  nbMode = q === "hivis" || q === "compact" ? q : localStorage.getItem("nb:uiMode");
  if (q === "hivis" || q === "compact") localStorage.setItem("nb:uiMode", q);
} catch (e) {}
if (nbMode !== "compact") document.documentElement.classList.add("hivis");
`;

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Image Iguana",
  description: "Local Gemini image generation studio",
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
      // The UI-mode boot script adds "hivis" before hydration; expected.
      suppressHydrationWarning
    >
      <body className="h-screen flex flex-col overflow-hidden font-sans">
        <script dangerouslySetInnerHTML={{ __html: UI_MODE_BOOT_SCRIPT }} />
        <header className="flex items-center gap-6 px-4 h-12 shrink-0 border-b border-neutral-800 bg-neutral-950/80">
          <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
            <span className="text-lg">🦎</span> Image Iguana
          </Link>
          <nav className="flex items-center gap-4 text-sm text-neutral-400">
            <Link href="/" className="hover:text-neutral-100 transition-colors">
              Studio
            </Link>
            <Link href="/prompts" className="hover:text-neutral-100 transition-colors">
              Prompts
            </Link>
            <Link href="/gallery" className="hover:text-neutral-100 transition-colors">
              Gallery
            </Link>
            <Link href="/usage" className="hover:text-neutral-100 transition-colors">
              Usage
            </Link>
          </nav>
          <div className="ml-auto flex items-center gap-3">
            <Link
              href="/tutorial"
              title="Learn what everything in the interface does"
              className="text-sm text-neutral-400 hover:text-neutral-100 transition-colors"
            >
              Tutorial
            </Link>
            <UIModeToggle />
            <ActiveJobsIndicator />
          </div>
        </header>
        <main className="flex-1 min-h-0">{children}</main>
      </body>
    </html>
  );
}
