import type { Metadata, Viewport } from "next";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { headers } from "next/headers";
import "@fontsource-variable/familjen-grotesk";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL("https://backstory0.vercel.app"),
  title: "Backstory | Personal movie and TV tracker",
  description: "Track movies and TV shows you watch in your browser.",
  openGraph: {
    title: "Backstory",
    description:
      "Track movies and TV shows you watch, rate them from 1 to 10, keep a watchlist, and view local stats. No feed, no ads, and no public profiles.",
    type: "website",
    images: [{ url: "/og.jpg", width: 1200, height: 750, alt: "Backstory" }],
  },
  twitter: {
    card: "summary_large_image",
  },
  robots: {
    index: false,
    follow: false,
  },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/icons/icon-192.png", type: "image/png" },
    ],
    shortcut: "/favicon.ico",
    apple: "/icons/apple-icon-180.png",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Backstory",
  },
};

export const viewport: Viewport = {
  themeColor: "#09090b",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

const themeInitScript = `
(function () {
  try {
    var rawMode = localStorage.getItem('backstory-theme-mode');
    var mode = (rawMode === 'dark' || rawMode === 'light' || rawMode === 'system') ? rawMode : 'dark';
    var rawAccent = localStorage.getItem('backstory-accent-color');
    var accent = (rawAccent && /^#[0-9a-fA-F]{6}$/.test(rawAccent)) ? rawAccent : '#e29a48';

    var resolvedMode = mode;
    if (mode === 'system') {
      resolvedMode = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }

    document.documentElement.setAttribute('data-theme', resolvedMode);
    document.documentElement.classList.toggle('dark', resolvedMode === 'dark');
    document.documentElement.style.setProperty('--app-accent', accent);

    function parseHex(hex) {
      var clean = hex.replace('#', '');
      if (clean.length !== 6) return [226, 154, 72];
      return [parseInt(clean.slice(0, 2), 16), parseInt(clean.slice(2, 4), 16), parseInt(clean.slice(4, 6), 16)];
    }
    function relLum(rgb) {
      function lin(c) { var s = c / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); }
      return 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2]);
    }
    function ratio(a, b) {
      var l1 = relLum(a), l2 = relLum(b);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    }
    function rgbToHsl(rgb) {
      var r = rgb[0] / 255, g = rgb[1] / 255, b = rgb[2] / 255;
      var max = Math.max(r, g, b), min = Math.min(r, g, b), h = 0, s = 0, l = (max + min) / 2;
      if (max !== min) {
        var d = max - min;
        s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
        if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
        else if (max === g) h = (b - r) / d + 2;
        else h = (r - g) / d + 4;
        h *= 60;
      }
      return [h, s, l];
    }
    function hslToRgb(h, s, l) {
      var c = (1 - Math.abs(2 * l - 1)) * s;
      var x = c * (1 - Math.abs(((h / 60) % 2) - 1));
      var m = l - c / 2, rp = 0, gp = 0, bp = 0;
      if (h >= 0 && h < 60) { rp = c; gp = x; }
      else if (h >= 60 && h < 120) { rp = x; gp = c; }
      else if (h >= 120 && h < 180) { gp = c; bp = x; }
      else if (h >= 180 && h < 240) { gp = x; bp = c; }
      else if (h >= 240 && h < 300) { rp = x; bp = c; }
      else { rp = c; bp = x; }
      return [(rp + m) * 255, (gp + m) * 255, (bp + m) * 255];
    }
    function toHex(rgb) {
      function p(v) { var h = Math.max(0, Math.min(255, Math.round(v))).toString(16); return h.length === 1 ? '0' + h : h; }
      return '#' + p(rgb[0]) + p(rgb[1]) + p(rgb[2]);
    }
    function getContrast(hex) {
      var rgb = parseHex(hex);
      return ratio(rgb, [9, 9, 11]) >= ratio(rgb, [255, 255, 255]) ? '#09090b' : '#ffffff';
    }
    function getAccentText(hex, modeVal) {
      var rgb = parseHex(hex);
      var surf = modeVal === 'light' ? [241, 245, 249] : [35, 35, 40];
      if (ratio(rgb, surf) >= 5.5) return hex;
      var hsl = rgbToHsl(rgb);
      var l = hsl[2], step = modeVal === 'light' ? -0.02 : 0.02;
      for (var i = 0; i < 45; i++) {
        l = Math.max(0.08, Math.min(0.92, l + step));
        var cand = hslToRgb(hsl[0], Math.min(1, hsl[1] * 1.05), l);
        if (ratio(cand, surf) >= 5.5) return toHex(cand);
      }
      return modeVal === 'light' ? '#7c4206' : '#f3be78';
    }
    function genComp(hex, modeVal) {
      var hsl = rgbToHsl(parseHex(hex));
      var targetHue = (hsl[0] + 140) % 360;
      return toHex(hslToRgb(targetHue, modeVal === 'light' ? 0.72 : 0.8, modeVal === 'light' ? 0.34 : 0.5));
    }

    document.documentElement.style.setProperty('--app-accent-foreground', getContrast(accent));
    document.documentElement.style.setProperty('--app-accent-text', getAccentText(accent, resolvedMode));
    document.documentElement.style.setProperty('--logo-letter', accent);
    document.documentElement.style.setProperty('--logo-film', '#f4f4f5');
    document.documentElement.style.setProperty('--logo-detail', '#111113');
    var completedColor = genComp(accent, resolvedMode);
    document.documentElement.style.setProperty('--app-completed', completedColor);
    document.documentElement.style.setProperty('--app-completed-foreground', getContrast(completedColor));
  } catch (e) {}
})();
`;

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const headersList = await headers();
  const nonce = headersList.get("x-nonce") || "";
  const isVercel = Boolean(process.env.VERCEL);

  return (
    <html lang="tr" suppressHydrationWarning>
      <head>
        <script
          nonce={nonce}
          dangerouslySetInnerHTML={{ __html: themeInitScript }}
        />
        <link rel="apple-touch-icon" href="/icons/apple-icon-180.png" />
      </head>
      <body className="font-sans bg-background text-foreground antialiased selection:bg-muted selection:text-accent min-h-dvh relative">
        {children}
        {isVercel && <Analytics />}
        {isVercel && <SpeedInsights />}
      </body>
    </html>
  );
}
