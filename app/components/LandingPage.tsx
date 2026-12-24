"use client";

import React, { useState, useEffect } from "react";
import Image from "next/image";
import { ArrowLeft, ArrowRight, Moon, Sun } from "lucide-react";
import { useTheme } from "@/hooks/useTheme";
import Logo from "./Logo";

interface LandingPageProps {
  onSignIn: () => void;
  onUseLocalMode: () => void;
  isSupabaseConfigured?: boolean;
  isReturningUser?: boolean;
  isAuthenticated?: boolean;
  onBackToLibrary?: () => void;
  onPrivacyClick: () => void;
  lang?: Lang;
  onLangChange?: (lang: Lang) => void;
}

export type Lang = "en" | "tr";

const CONTENT = {
  en: {
    h1: "A personal movie and TV log I built for myself.",
    lead: "I wanted a simple place to mark what I watched, rate it from 1 to 10, and keep a watchlist. There are no social feeds, followers, comments, or ads. Your library stays in your browser by default.",
    useWithoutAccount: "Use without an account",
    backToLibrary: "Back to my library",
    signIn: "Sign in",
    localNote:
      "Local mode keeps your library in your browser and never stores it on a server. Title TMDB IDs still pass through our server to fetch details. Clearing site data deletes your library. You can export or import a backup file from Settings at any time.",
    heroShotAlt:
      "Backstory local mode library showing watched movies and TV shows with ratings and rewatch counts",
    heroShotCaption:
      "Local mode library with watched titles, 1 to 10 ratings, and rewatch counts stored in your browser.",
    featuredTitle: "Your browser calculates your viewing stats.",
    featuredBody:
      "Once you log at least 10 titles, the Stats tab adds up your watch time from TMDB runtimes, plots your 1 to 10 ratings, breaks down your top genres, and shows your most rewatched title. Everything runs in your browser from your own records. You can also update or clear ratings in bulk from the rating manager.",
    featuredShotAlt:
      "Backstory viewing stats in local mode showing watch time, rating distribution, and top genres",
    featuredShotCaption:
      "Stats tab in local mode. Optional AI recommendations work only for signed-in accounts.",
    detailsHeading: "What else it does",
    details: [
      {
        term: "Search and details",
        body: "Search movies and TV shows through TMDB and check Now playing and Upcoming releases in Turkey. Open one detail panel for cast, director or creator credits, YouTube trailers from youtube-nocookie.com, movie collections, and streaming options in Turkey.",
      },
      {
        term: "Watchlist and filters",
        body: "Keep watched titles and your watchlist separate, count rewatches, pick a random title from your watchlist, and undo recent changes. Filter by media type, genre, release year, rating, or streaming platform.",
      },
      {
        term: "What is left out",
        body: "There is no social feed, no follower count, no user reviews, no public profile URL, no push notifications, and no ads.",
      },
      {
        term: "Where your data lives",
        body: "Your library stays in your browser and is never stored on a server. Title TMDB IDs pass through our server to fetch details and translations. You can download a backup anytime. New accounts are not open on this site. If you want sync and AI recommendations, you can self-host the code.",
      },
      {
        term: "Built with AI and open source",
        body: "I built Backstory entirely with AI and released the code under the MIT License. You can self-host local mode with only a TMDB API key, or add Supabase, Upstash Redis, and Groq if you want accounts.",
      },
    ],
    privacyLabel: "Privacy and data notice",
    licenseLabel: "MIT License",
    switchToLight: "Switch to light mode",
    switchToDark: "Switch to dark mode",
  },
  tr: {
    h1: "Kendim için yaptığım sade bir film ve dizi günlüğü.",
    lead: "İzlediklerimi işaretleyip puan verebileceğim, izleme listemi de tutabileceğim sade bir yer istedim. Sosyal akış, takipçi, yorum ve reklam yok. Kütüphanen varsayılan olarak tarayıcında kalır.",
    useWithoutAccount: "Hesapsız kullan",
    backToLibrary: "Kütüphaneme dön",
    signIn: "Giriş yap",
    localNote:
      "Yerel modda kütüphanen yalnızca tarayıcında saklanır ve sunucuda tutulmaz. Detay bilgilerini almak için yapımların TMDB kimlikleri sunucu üzerinden geçer. Site verilerini temizlersen kayıtların silinir. Ayarlar'dan istediğin zaman yedek indirip geri yükleyebilirsin.",
    heroShotAlt:
      "Backstory yerel mod kütüphanesi: izlenen filmler, diziler, puanlar ve tekrar izleme sayıları",
    heroShotCaption:
      "Yerel mod kütüphanesi. İzlenen yapımlar, 1'den 10'a puanlar ve tekrar sayıları tarayıcında tutulur.",
    featuredTitle: "İzleme istatistiklerin tarayıcında hesaplanır.",
    featuredBody:
      "En az 10 yapım eklediğinde İstatistikler sekmesi TMDB sürelerinden toplam izleme süreni toplar, 1'den 10'a puan dağılımını çizer, en çok izlediğin türleri sıralar ve en çok tekrar izlediğin yapımı gösterir. Tüm hesaplamalar tarayıcında kendi kayıtların üzerinden yapılır. Puan yönetiminden puanları topluca düzenleyip silebilirsin.",
    featuredShotAlt:
      "Backstory yerel mod istatistik ekranı: toplam izleme süresi, puan dağılımı ve en çok izlenen türler",
    featuredShotCaption:
      "Yerel modda istatistik ekranı. İsteğe bağlı yapay zekâ önerileri yalnızca giriş yapılmış hesaplarda çalışır.",
    detailsHeading: "Diğer özellikler",
    details: [
      {
        term: "Arama ve detaylar",
        body: "TMDB üzerinden film ve dizi ara, Türkiye'de vizyondakileri ve yakında çıkacakları gör. Oyuncuları, yönetmenlerin ve dizi yaratıcılarının diğer yapımlarını, youtube-nocookie.com fragmanlarını, film serilerini ve Türkiye'deki yayın platformlarını tek panelde aç.",
      },
      {
        term: "İzleme listesi ve filtreler",
        body: "İzlediklerini ve izleyeceklerini ayrı tut, tekrar izleme sayısını işle, izleme listenden rastgele bir yapım seç ve son işlemini geri al. Tür, yıl aralığı, puan, medya türü veya platforma göre filtrele.",
      },
      {
        term: "Bilerek koymadıklarım",
        body: "Sosyal akış, takipçi sayısı, kullanıcı yorumları, herkese açık profil adresi, bildirim ve reklam yok.",
      },
      {
        term: "Verilerin nerede saklanır",
        body: "Kütüphanen tarayıcında kalır, sunucuda saklanmaz ve yedeğini indirebilirsin. Detay ve çeviri bilgilerini almak için yapımların TMDB kimlikleri sunucu üzerinden geçer. Bu sitede yeni hesap açılmıyor. Senkron ve yapay zekâ önerisi istersen kodu kendin kurabilirsin.",
      },
      {
        term: "Yapay zekâ ve açık kaynak",
        body: "Backstory'yi tamamen yapay zekâyla geliştirdim ve kodu MIT Lisansı ile paylaştım. Yalnızca bir TMDB API anahtarıyla yerel modu kendin barındırabilirsin. Hesap ve yapay zekâ önerileri istersen Supabase, Upstash Redis ve Groq ekleyebilirsin.",
      },
    ],
    privacyLabel: "Gizlilik ve KVKK",
    licenseLabel: "MIT Lisansı",
    switchToLight: "Aydınlık temaya geç",
    switchToDark: "Koyu temaya geç",
  },
};

function getInitialLanguage(): Lang {
  if (typeof window === "undefined") return "tr";
  try {
    const saved = localStorage.getItem("backstory-landing-lang");
    if (saved === "tr" || saved === "en") return saved;
  } catch {}

  if (typeof navigator !== "undefined" && navigator.language) {
    return navigator.language.toLowerCase().startsWith("tr") ? "tr" : "en";
  }
  return "tr";
}

export default function LandingPage({
  onSignIn,
  onUseLocalMode,
  isSupabaseConfigured = true,
  isReturningUser = false,
  isAuthenticated = false,
  onBackToLibrary,
  onPrivacyClick,
  lang: controlledLang,
  onLangChange,
}: LandingPageProps) {
  const [internalLang, setInternalLang] = useState<Lang>(getInitialLanguage);
  const lang = controlledLang ?? internalLang;
  const { resolvedMode, updateMode } = useTheme();

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.lang = lang;
    }
  }, [lang]);

  const handleLanguageChange = (nextLang: Lang) => {
    if (onLangChange) {
      onLangChange(nextLang);
    } else {
      setInternalLang(nextLang);
      try {
        localStorage.setItem("backstory-landing-lang", nextLang);
      } catch {}
    }
  };

  const t = CONTENT[lang];
  const currentYear = new Date().getFullYear();

  return (
    <div className="min-h-dvh bg-background text-foreground flex flex-col selection:bg-muted selection:text-accent-text">
      <header className="border-b border-border/80 px-5 sm:px-8 py-4">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <Logo className="h-9 w-auto flex-shrink-0" />
            <span className="text-lg font-bold tracking-tight text-foreground leading-none">
              Backstory
            </span>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3.5">
            <div className="flex items-center gap-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => handleLanguageChange("tr")}
                aria-pressed={lang === "tr"}
                className={`px-2 py-1 rounded-md transition-colors cursor-pointer ${
                  lang === "tr"
                    ? "bg-muted text-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                TR
              </button>
              <button
                type="button"
                onClick={() => handleLanguageChange("en")}
                aria-pressed={lang === "en"}
                className={`px-2 py-1 rounded-md transition-colors cursor-pointer ${
                  lang === "en"
                    ? "bg-muted text-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                EN
              </button>
            </div>

            <button
              type="button"
              onClick={() =>
                updateMode(resolvedMode === "dark" ? "light" : "dark")
              }
              aria-label={
                resolvedMode === "dark" ? t.switchToLight : t.switchToDark
              }
              title={resolvedMode === "dark" ? t.switchToLight : t.switchToDark}
              className="p-1.5 rounded-lg border border-border bg-card text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
            >
              {resolvedMode === "dark" ? (
                <Sun className="w-3.5 h-3.5" />
              ) : (
                <Moon className="w-3.5 h-3.5" />
              )}
            </button>

            {isReturningUser && onBackToLibrary ? (
              <button
                type="button"
                onClick={onBackToLibrary}
                className="hidden sm:inline-flex bg-accent text-accent-foreground font-bold text-xs px-3 py-1.5 rounded-lg transition-opacity hover:opacity-90 items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>{t.backToLibrary}</span>
              </button>
            ) : (
              isSupabaseConfigured && (
                <button
                  type="button"
                  onClick={onSignIn}
                  className="text-xs font-medium text-muted-foreground hover:text-accent-text transition-colors cursor-pointer"
                >
                  {t.signIn}
                </button>
              )
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-5 sm:px-8 py-12 sm:py-20 space-y-20 sm:space-y-28">
        {/* Left-aligned Hero with real product screenshot */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start lg:items-center">
          <div className="lg:col-span-5 text-left space-y-6">
            <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-foreground leading-[1.08]">
              {t.h1}
            </h1>

            <p className="text-base text-muted-foreground dark:text-foreground/85 leading-relaxed max-w-prose">
              {t.lead}
            </p>

            <div className="space-y-3 pt-1">
              <div className="flex flex-wrap items-center gap-3">
                {isReturningUser && onBackToLibrary ? (
                  <button
                    type="button"
                    onClick={onBackToLibrary}
                    className="bg-accent text-accent-foreground font-bold text-sm px-5 py-3 rounded-xl transition-opacity hover:opacity-90 inline-flex items-center gap-2 cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>{t.backToLibrary}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onUseLocalMode}
                    className="bg-accent text-accent-foreground font-bold text-sm px-5 py-3 rounded-xl transition-opacity hover:opacity-90 inline-flex items-center gap-2 cursor-pointer"
                  >
                    <span>{t.useWithoutAccount}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                )}
              </div>

              {isSupabaseConfigured && !isAuthenticated && (
                <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
                  <button
                    type="button"
                    onClick={onSignIn}
                    className="text-muted-foreground hover:text-accent-text underline underline-offset-4 decoration-border hover:decoration-accent transition-colors cursor-pointer"
                  >
                    {t.signIn}
                  </button>
                </div>
              )}
            </div>

            <p className="text-xs text-muted-foreground leading-relaxed border-l-2 border-accent-text/70 dark:border-accent/60 pl-3.5 max-w-md">
              {t.localNote}
            </p>
          </div>

          <figure className="lg:col-span-7 space-y-2.5 min-w-0">
            <div className="relative aspect-[16/10] w-full overflow-hidden rounded-xl border border-border bg-card shadow-sm dark:shadow-none">
              <Image
                key={`hero-${lang}`}
                src={
                  lang === "en"
                    ? "/screenshots/app-library-en-desktop.jpg"
                    : "/screenshots/app-library-tr-desktop.jpg"
                }
                alt={t.heroShotAlt}
                width={1440}
                height={900}
                priority
                fetchPriority="high"
                className="w-full h-full object-cover object-top"
              />
            </div>
            <figcaption className="text-xs text-muted-foreground">
              {t.heroShotCaption}
            </figcaption>
          </figure>
        </section>

        {/* One large feature with real screenshot */}
        <section className="pt-14 sm:pt-16 border-t border-border/80 space-y-8">
          <div className="max-w-2xl space-y-3">
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground leading-tight">
              {t.featuredTitle}
            </h2>
            <p className="text-base text-muted-foreground dark:text-foreground/85 leading-relaxed">
              {t.featuredBody}
            </p>
          </div>

          <figure className="space-y-2.5">
            <div className="relative aspect-[16/10] w-full overflow-hidden rounded-xl border border-border bg-card shadow-sm dark:shadow-none">
              <Image
                key={`stats-${lang}`}
                src={
                  lang === "en"
                    ? "/screenshots/app-stats-en-desktop.jpg"
                    : "/screenshots/app-stats-tr-desktop.jpg"
                }
                alt={t.featuredShotAlt}
                width={1440}
                height={900}
                className="w-full h-full object-cover object-top"
              />
            </div>
            <figcaption className="text-xs text-muted-foreground">
              {t.featuredShotCaption}
            </figcaption>
          </figure>
        </section>

        {/* Plain list for the rest */}
        <section className="pt-14 sm:pt-16 border-t border-border/80 space-y-8">
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
            {t.detailsHeading}
          </h2>

          <dl className="divide-y divide-border/80">
            {t.details.map((row) => (
              <div
                key={row.term}
                className="py-6 first:pt-2 grid grid-cols-1 md:grid-cols-12 gap-2 md:gap-8"
              >
                <dt className="md:col-span-4 text-base font-semibold text-foreground">
                  {row.term}
                </dt>
                <dd className="md:col-span-8 text-sm sm:text-base text-muted-foreground dark:text-foreground/85 leading-relaxed">
                  {row.body}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      </main>

      <footer className="border-t border-border/80 px-5 sm:px-8 py-8 text-xs text-muted-foreground">
        <div className="max-w-6xl mx-auto flex flex-col md:flex-row items-start md:items-center justify-between gap-5">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <button
              type="button"
              onClick={onPrivacyClick}
              className="hover:text-accent-text transition-colors cursor-pointer"
            >
              {t.privacyLabel}
            </button>
            <span aria-hidden="true">·</span>
            <a
              href="https://malionurlucan.com"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-accent-text transition-colors"
            >
              malionurlucan.com
            </a>
            <span aria-hidden="true">·</span>
            <a
              href="https://github.com/malii0"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-accent-text transition-colors"
            >
              GitHub
            </a>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              © {currentYear} Backstory · {t.licenseLabel}
            </span>
          </div>

          <a
            href="https://www.themoviedb.org/"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors"
          >
            <Image
              src="/tmdb-logo.svg"
              alt="TMDB Logo"
              width={60}
              height={14}
              unoptimized
              className="h-3.5 w-auto object-contain flex-shrink-0"
            />
            <span className="text-[11px] leading-snug">
              This product uses the TMDB API but is not endorsed or certified by
              TMDB.
            </span>
          </a>
        </div>
      </footer>
    </div>
  );
}
