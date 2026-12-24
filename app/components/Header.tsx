"use client";

import React from "react";
import Image from "next/image";
import {
  LogOut,
  LogIn,
  Compass,
  CheckCircle2,
  Bookmark,
  BarChart3,
  ShieldCheck,
  Settings,
  HardDrive,
} from "lucide-react";
import { ActiveTab } from "@/lib/types";
import { useI18n } from "@/lib/i18n";
import Logo from "./Logo";
import HorizontalScrollRow from "./HorizontalScrollRow";

interface HeaderProps {
  activeTab: ActiveTab;
  setActiveTab: (tab: ActiveTab) => void;
  isAuthenticated: boolean;
  isLocalMode?: boolean;
  isSupabaseConfigured?: boolean;
  onLogoClick: () => void;
  onLoginClick: () => void;
  onLogoutClick: () => void;
  onPrivacyClick: () => void;
  isHidden?: boolean;
}

export default function Header({
  activeTab,
  setActiveTab,
  isAuthenticated,
  isLocalMode = false,
  isSupabaseConfigured = true,
  onLogoClick,
  onLoginClick,
  onLogoutClick,
  onPrivacyClick,
  isHidden = false,
}: HeaderProps) {
  const { t } = useI18n();

  const navItems: Array<{
    id: ActiveTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: "explore", label: t.header.explore, icon: Compass },
    { id: "completed", label: t.header.completed, icon: CheckCircle2 },
    { id: "watchlist", label: t.header.watchlist, icon: Bookmark },
    { id: "stats", label: t.header.stats, icon: BarChart3 },
    { id: "settings", label: t.header.settings, icon: Settings },
  ];

  return (
    <header
      className={`sticky top-0 z-40 bg-background/90 border-b border-border -mx-4 sm:-mx-6 md:-mx-8 lg:-mx-10 px-4 sm:px-6 md:px-8 lg:px-10 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4 transition-all duration-300 ease-in-out ${
        isHidden ? "-translate-y-full" : "translate-y-0"
      }`}
    >
      <div className="flex items-center gap-2 sm:gap-3">
        <button
          type="button"
          onClick={onLogoClick}
          title={t.header.openLandingAria}
          aria-label={t.header.openLandingAria}
          className="flex items-center gap-2.5 sm:gap-3 rounded-xl text-left hover:opacity-85 transition-opacity cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <Logo className="h-11 w-auto flex-shrink-0" />

          <h1 className="text-2xl font-bold tracking-tight text-foreground leading-none">
            Backstory
          </h1>
        </button>

        <div className="flex items-center gap-1.5">
            <a
              href="https://www.themoviedb.org/"
              target="_blank"
              rel="noopener noreferrer"
              title="This product uses the TMDB API but is not endorsed or certified by TMDB."
              className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-card border border-border hover:border-border/80 transition-all opacity-80 hover:opacity-100"
            >
              <div className="h-3.5 w-auto relative">
                <Image
                  src="/tmdb-logo.svg"
                  alt="TMDB Logo"
                  width={60}
                  height={14}
                  unoptimized
                  className="h-3.5 w-auto object-contain"
                />
              </div>
            </a>

            <button
              onClick={onPrivacyClick}
              title={t.common.privacyTitle}
              aria-label={t.common.privacyAria}
              className="p-1.5 rounded-lg bg-card border border-border text-muted-foreground hover:text-accent-text hover:border-border/80 transition-all flex items-center justify-center"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
            </button>

            {isLocalMode && !isAuthenticated && (
              <button
                type="button"
                onClick={() => setActiveTab("settings")}
                title={t.header.localModeTitle}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-accent/15 border border-accent/30 text-accent-text text-[10px] font-bold hover:bg-accent/25 transition-colors cursor-pointer whitespace-nowrap flex-shrink-0"
              >
                <HardDrive className="w-3 h-3" />
                <span>{t.header.localMode}</span>
              </button>
            )}
        </div>
      </div>

      <div className="flex items-center gap-2 sm:gap-3 min-w-0">
        <HorizontalScrollRow
          as="nav"
          compact
          className="min-w-0 flex-1 md:flex-initial"
          scrollClassName="flex items-center gap-1 bg-card p-1.5 rounded-xl border border-border"
        >
          {navItems.map(({ id, label, icon: Icon }) => {
            const isActive = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                aria-current={isActive ? "page" : undefined}
                className={`px-3 sm:px-3.5 py-2 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 whitespace-nowrap flex-shrink-0 border cursor-pointer ${
                  isActive
                    ? "bg-accent/15 border-accent/35 text-accent-text shadow-sm"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                }`}
              >
                <Icon className="w-3.5 h-3.5 flex-shrink-0" />
                <span>{label}</span>
              </button>
            );
          })}
        </HorizontalScrollRow>

        {isAuthenticated ? (
          <div className="flex items-center gap-2">
            <button
              onClick={onLogoutClick}
              title={t.common.signOut}
              aria-label={t.header.signOutAria}
              className="p-2.5 rounded-xl bg-card border border-border text-muted-foreground hover:text-red-600 dark:hover:text-red-400 transition-colors flex-shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        ) : isSupabaseConfigured ? (
          <button
            onClick={onLoginClick}
            className="px-4 py-2 rounded-xl bg-accent text-accent-foreground transition-colors flex items-center gap-2 text-xs font-bold flex-shrink-0 cursor-pointer"
          >
            <LogIn className="w-4 h-4" />
            <span>{t.common.signIn}</span>
          </button>
        ) : null}
      </div>
    </header>
  );
}
