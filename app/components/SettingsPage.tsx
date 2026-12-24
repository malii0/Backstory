"use client";

import React, { useState, useRef, useMemo } from "react";
import Image from "next/image";
import { useTheme, getContrastColor } from "@/hooks/useTheme";
import { supabase } from "@/lib/supabase";
import { mapAuthError } from "@/lib/authErrors";
import { LogMetadata } from "@/lib/types";
import { useI18n } from "@/lib/i18n";
import {
  WATCH_REGIONS,
  type WatchRegionCode,
  isValidWatchRegion,
} from "@/lib/region";
import {
  downloadLocalBackup,
  parseAndValidateLocalBackup,
  MAX_BACKUP_FILE_BYTES,
} from "@/lib/localBackup";
import {
  Check,
  Sun,
  Moon,
  Palette,
  KeyRound,
  Mail,
  Monitor,
  HardDrive,
  AlertTriangle,
  Download,
  Upload,
  LogIn,
  ArrowLeft,
  Globe,
  MapPin,
  Info,
  ShieldCheck,
  ExternalLink,
} from "lucide-react";

interface SettingsPageProps {
  isAuthenticated: boolean;
  isLocalMode: boolean;
  isSupabaseConfigured: boolean;
  logs: Record<string, LogMetadata>;
  watchRegion: WatchRegionCode;
  onWatchRegionChange: (region: WatchRegionCode) => void;
  onImportLocalLogs: (
    logs: Record<string, LogMetadata>,
    mode: "merge" | "replace",
  ) => Promise<{ ok: boolean; added: number; updated: number; total: number }>;
  onLoginClick: () => void;
  onExitLocalMode: () => void;
  onPrivacyClick: () => void;
}

export default function SettingsPage({
  isAuthenticated,
  isLocalMode,
  isSupabaseConfigured,
  logs,
  watchRegion,
  onWatchRegionChange,
  onImportLocalLogs,
  onLoginClick,
  onExitLocalMode,
  onPrivacyClick,
}: SettingsPageProps) {
  const { lang, setLang, t } = useI18n();
  const [passwordLoading, setPasswordLoading] = useState(false);
  const [passwordMsg, setPasswordMsg] = useState<{
    text: string;
    isError: boolean;
  } | null>(null);

  const [importMode, setImportMode] = useState<"merge" | "replace">("merge");
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupMsg, setBackupMsg] = useState<{
    text: string;
    isError: boolean;
  } | null>(null);
  const [pendingReplace, setPendingReplace] = useState<{
    logs: Record<string, LogMetadata>;
    count: number;
    skipped: number;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const { mode, accent, updateMode, updateAccent, ACCENT_COLORS } = useTheme();

  const localCounts = useMemo(() => {
    const entries = Object.values(logs);
    const total = entries.length;
    const completed = entries.filter((l) => l.isCompleted).length;
    const watchlist = entries.filter((l) => l.isWatchlist).length;
    return { total, completed, watchlist };
  }, [logs]);

  const handleSendResetEmail = async () => {
    if (!supabase) return;
    setPasswordMsg(null);
    setPasswordLoading(true);

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user || !user.email) {
        throw new Error(t.settings.emailNotFound);
      }

      const { error } = await supabase.auth.resetPasswordForEmail(user.email, {
        redirectTo: `${window.location.origin}`,
      });

      if (error) throw error;

      setPasswordMsg({
        text: t.settings.passwordSentSuccess,
        isError: false,
      });
    } catch (err: unknown) {
      if (process.env.NODE_ENV !== "production") {
        console.error(err);
      }
      setPasswordMsg({
        text: mapAuthError(err, lang),
        isError: true,
      });
    } finally {
      setPasswordLoading(false);
    }
  };

  const handleExportJson = () => {
    setBackupMsg(null);
    setPendingReplace(null);

    if (localCounts.total === 0) {
      setBackupMsg({
        text: t.settings.exportEmptyError,
        isError: true,
      });
      return;
    }

    try {
      const { filename, itemCount } = downloadLocalBackup(logs);
      setBackupMsg({
        text: t.settings.exportSuccess(itemCount, filename),
        isError: false,
      });
    } catch {
      setBackupMsg({
        text: t.settings.exportError,
        isError: true,
      });
    }
  };

  const runImport = async (
    parsedLogs: Record<string, LogMetadata>,
    targetMode: "merge" | "replace",
    skipped: number,
  ) => {
    setBackupBusy(true);
    setBackupMsg(null);
    try {
      const result = await onImportLocalLogs(parsedLogs, targetMode);
      if (!result.ok) {
        setBackupMsg({
          text: t.settings.importWriteError,
          isError: true,
        });
        return;
      }

      const skippedSuffix =
        skipped > 0 ? t.settings.importSkippedSuffix(skipped) : "";
      if (targetMode === "replace") {
        setBackupMsg({
          text: t.settings.importReplaceSuccess(result.total, skippedSuffix),
          isError: false,
        });
      } else {
        setBackupMsg({
          text: t.settings.importMergeSuccess(
            result.added,
            result.updated,
            result.total,
            skippedSuffix,
          ),
          isError: false,
        });
      }
    } finally {
      setBackupBusy(false);
      setPendingReplace(null);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setBackupMsg(null);
    setPendingReplace(null);

    if (file.size > MAX_BACKUP_FILE_BYTES) {
      setBackupMsg({
        text: t.settings.importTooLargeError,
        isError: true,
      });
      return;
    }

    try {
      const text = await file.text();
      const parsed = parseAndValidateLocalBackup(text, lang);

      if (!parsed.ok) {
        setBackupMsg({ text: parsed.error, isError: true });
        return;
      }

      if (importMode === "replace" && localCounts.total > 0) {
        setPendingReplace({
          logs: parsed.logs,
          count: parsed.count,
          skipped: parsed.skipped,
        });
        return;
      }

      await runImport(parsed.logs, importMode, parsed.skipped);
    } catch {
      setBackupMsg({
        text: t.settings.importReadError,
        isError: true,
      });
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div className="pb-2 border-b border-border/60">
        <h2 className="text-xl font-extrabold text-foreground">
          {t.settings.title}
        </h2>
        <p className="text-xs text-muted-foreground">
          {isLocalMode && !isAuthenticated
            ? t.settings.subtitleLocal
            : t.settings.subtitleCloud}
        </p>
      </div>

      {/* Language & Region Card */}
      <div className="bg-card/80 border border-border/80 p-5 sm:p-6 rounded-3xl space-y-5 shadow-sm">
        <div className="space-y-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <span className="text-sm font-semibold text-foreground flex items-center gap-2">
              <Globe className="w-4 h-4 text-accent" /> {t.settings.languageTitle}
            </span>
            <div className="flex items-center gap-1 bg-background/60 p-1 rounded-xl border border-border self-start sm:self-auto">
              <button
                type="button"
                onClick={() => setLang("tr")}
                aria-pressed={lang === "tr"}
                className={`px-3 py-1.5 rounded-lg text-xs transition-all cursor-pointer ${
                  lang === "tr"
                    ? "bg-muted text-accent-text font-bold"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Türkçe (TR)
              </button>
              <button
                type="button"
                onClick={() => setLang("en")}
                aria-pressed={lang === "en"}
                className={`px-3 py-1.5 rounded-lg text-xs transition-all cursor-pointer ${
                  lang === "en"
                    ? "bg-muted text-accent-text font-bold"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                English (EN)
              </button>
            </div>
          </div>
          <p className="text-xs text-muted-foreground leading-relaxed">
            {t.settings.languageSubtitle}
          </p>
        </div>

        <div className="pt-4 border-t border-border/60 space-y-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <label
              htmlFor="settings-watch-region"
              className="text-sm font-semibold text-foreground flex items-center gap-2"
            >
              <MapPin className="w-4 h-4 text-accent" /> {t.settings.regionTitle}
            </label>
            <select
              id="settings-watch-region"
              value={watchRegion}
              onChange={(e) => {
                if (isValidWatchRegion(e.target.value)) {
                  onWatchRegionChange(e.target.value);
                }
              }}
              className="bg-background border border-border rounded-xl px-3 py-2 text-xs font-medium text-foreground focus:outline-none focus:border-accent/50 self-start sm:self-auto cursor-pointer"
            >
              {WATCH_REGIONS.map((region) => (
                <option key={region.code} value={region.code}>
                  {lang === "en" ? region.nameEn : region.nameTr} ({region.code})
                </option>
              ))}
            </select>
          </div>
          <p className="text-xs text-muted-foreground leading-relaxed">
            {t.settings.regionSubtitle}
          </p>
        </div>
      </div>

      {/* Local Storage & Backup Card */}
      {isLocalMode && !isAuthenticated && (
        <div className="bg-card/80 border border-border/80 p-5 sm:p-6 rounded-3xl space-y-5 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-foreground font-semibold">
              <HardDrive className="w-4 h-4 text-accent" />
              <h3>{t.settings.localStorageTitle}</h3>
            </div>
            <span className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-accent/15 border border-accent/30 text-accent-text">
              {t.settings.recordCountBadge(localCounts.total)}
            </span>
          </div>

          <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-300 text-amber-950 dark:bg-amber-500/10 dark:border-amber-500/30 dark:text-amber-200 flex items-start gap-2.5 text-xs leading-relaxed">
            <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400 flex-shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-bold">{t.settings.warningTitle}</p>
              <p className="opacity-90">{t.settings.warningBody}</p>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5 text-center">
            <div className="bg-background/60 border border-border/80 rounded-2xl p-3">
              <p className="text-lg font-black text-foreground tabular-nums">
                {localCounts.total}
              </p>
              <p className="text-[10px] text-muted-foreground font-medium">
                {t.settings.statTotal}
              </p>
            </div>
            <div className="bg-background/60 border border-border/80 rounded-2xl p-3">
              <p className="text-lg font-black text-foreground tabular-nums">
                {localCounts.completed}
              </p>
              <p className="text-[10px] text-muted-foreground font-medium">
                {t.settings.statCompleted}
              </p>
            </div>
            <div className="bg-background/60 border border-border/80 rounded-2xl p-3">
              <p className="text-lg font-black text-foreground tabular-nums">
                {localCounts.watchlist}
              </p>
              <p className="text-[10px] text-muted-foreground font-medium">
                {t.settings.statWatchlist}
              </p>
            </div>
          </div>

          {backupMsg && (
            <div
              className={`p-3 rounded-xl text-xs border ${
                backupMsg.isError
                  ? "bg-red-50 text-red-700 border-red-200 dark:bg-red-950/50 dark:text-red-400 dark:border-red-900/50"
                  : "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-400 dark:border-emerald-900/50"
              }`}
            >
              {backupMsg.text}
            </div>
          )}

          {pendingReplace && (
            <div className="p-4 rounded-2xl bg-red-50 border border-red-200 dark:bg-red-950/30 dark:border-red-500/40 space-y-3">
              <p className="text-xs text-foreground leading-relaxed">
                {t.settings.replaceConfirmPrefix}{" "}
                <span className="font-bold text-accent-text">
                  {localCounts.total}
                </span>{" "}
                {t.settings.replaceConfirmMiddle}{" "}
                <span className="font-bold text-accent-text">
                  {pendingReplace.count}
                </span>{" "}
                {t.settings.replaceConfirmSuffix}
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={backupBusy}
                  onClick={() =>
                    void runImport(
                      pendingReplace.logs,
                      "replace",
                      pendingReplace.skipped,
                    )
                  }
                  className="px-3.5 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-bold transition cursor-pointer disabled:opacity-50"
                >
                  {backupBusy
                    ? t.settings.importingBtn
                    : t.settings.replaceConfirmBtn}
                </button>
                <button
                  type="button"
                  disabled={backupBusy}
                  onClick={() => setPendingReplace(null)}
                  className="px-3.5 py-2 rounded-xl bg-background border border-border text-foreground hover:bg-muted text-xs font-semibold transition cursor-pointer"
                >
                  {t.common.cancel}
                </button>
              </div>
            </div>
          )}

          <div className="space-y-4 pt-2 border-t border-border/60">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-foreground">
                  {t.settings.exportTitle}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {t.settings.exportBody}
                </p>
              </div>
              <button
                type="button"
                onClick={handleExportJson}
                disabled={localCounts.total === 0}
                className="py-2.5 px-4 rounded-xl bg-accent text-accent-foreground text-xs font-bold transition hover:opacity-90 flex items-center justify-center gap-2 flex-shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Download className="w-4 h-4" />
                <span>{t.settings.exportBtn}</span>
              </button>
            </div>

            <div className="space-y-3 pt-4 border-t border-border/60">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-foreground">
                    {t.settings.importTitle}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {t.settings.importBody}
                  </p>
                </div>
                <div className="flex items-center gap-1 bg-background/60 p-1 rounded-xl border border-border self-start sm:self-auto">
                  <button
                    type="button"
                    onClick={() => {
                      setImportMode("merge");
                      setPendingReplace(null);
                    }}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] transition-all cursor-pointer ${
                      importMode === "merge"
                        ? "bg-muted text-accent-text font-bold"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {t.settings.modeMerge}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setImportMode("replace");
                      setPendingReplace(null);
                    }}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] transition-all cursor-pointer ${
                      importMode === "replace"
                        ? "bg-muted text-accent-text font-bold"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {t.settings.modeReplace}
                  </button>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <p className="text-[11px] text-muted-foreground">
                  {importMode === "merge"
                    ? t.settings.modeMergeHint
                    : t.settings.modeReplaceHint}
                </p>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={backupBusy}
                  onClick={() => fileInputRef.current?.click()}
                  className="py-2.5 px-4 rounded-xl border border-border bg-background hover:bg-muted text-foreground text-xs font-semibold transition flex items-center justify-center gap-2 flex-shrink-0 cursor-pointer disabled:opacity-50"
                >
                  <Upload className="w-4 h-4 text-accent" />
                  <span>
                    {backupBusy
                      ? t.settings.importingFileBtn
                      : t.settings.selectJsonBtn}
                  </span>
                </button>
              </div>
            </div>
          </div>

          {isSupabaseConfigured && (
            <div className="pt-4 border-t border-border/60 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
              <p className="text-[11px] text-muted-foreground">
                {t.settings.cloudHint}
              </p>
              <div className="flex items-center gap-2 flex-shrink-0">
                <button
                  type="button"
                  onClick={onExitLocalMode}
                  className="px-3 py-2 rounded-xl border border-border bg-background hover:bg-muted text-muted-foreground hover:text-foreground text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>{t.settings.homeBtn}</span>
                </button>
                <button
                  type="button"
                  onClick={onLoginClick}
                  className="px-3.5 py-2 rounded-xl bg-accent text-accent-foreground text-xs font-bold transition hover:opacity-90 flex items-center gap-1.5 cursor-pointer"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>{t.common.signIn}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Theme Card */}
      <div className="bg-card/80 border border-border/80 p-5 sm:p-6 rounded-3xl space-y-5 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <span className="text-sm font-semibold text-foreground flex items-center gap-2">
            <Sun className="w-4 h-4 text-accent" /> {t.settings.themeMode}
          </span>
          <div className="flex items-center gap-1 bg-background/60 p-1 rounded-xl border border-border">
            <button
              type="button"
              onClick={() => updateMode("dark")}
              className={`p-2 rounded-lg text-xs transition-all flex items-center gap-1.5 cursor-pointer ${
                mode === "dark"
                  ? "bg-muted text-accent-text font-bold"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Moon className="w-3.5 h-3.5" /> {t.settings.themeDark}
            </button>
            <button
              type="button"
              onClick={() => updateMode("light")}
              className={`p-2 rounded-lg text-xs transition-all flex items-center gap-1.5 cursor-pointer ${
                mode === "light"
                  ? "bg-muted text-accent-text font-bold"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Sun className="w-3.5 h-3.5" /> {t.settings.themeLight}
            </button>
            <button
              type="button"
              onClick={() => updateMode("system")}
              className={`p-2 rounded-lg text-xs transition-all flex items-center gap-1.5 cursor-pointer ${
                mode === "system"
                  ? "bg-muted text-accent-text font-bold"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Monitor className="w-3.5 h-3.5" /> {t.settings.themeSystem}
            </button>
          </div>
        </div>

        <div className="space-y-3 pt-4 border-t border-border/60">
          <span className="text-sm font-semibold text-foreground flex items-center gap-2">
            <Palette className="w-4 h-4 text-accent" /> {t.settings.accentColor}
          </span>
          <div className="flex flex-wrap items-center gap-3">
            {ACCENT_COLORS.map((col) => {
              const isActive = accent.toLowerCase() === col.value.toLowerCase();
              const colorLabel = lang === "en" ? col.nameEn : col.name;
              return (
                <button
                  key={col.id}
                  type="button"
                  onClick={() => updateAccent(col.value)}
                  title={colorLabel}
                  aria-label={colorLabel}
                  className={`w-9 h-9 rounded-full transition-all flex items-center justify-center border cursor-pointer ${
                    isActive
                      ? "ring-2 ring-foreground scale-110 border-transparent"
                      : "border-border/40 hover:scale-105"
                  }`}
                  style={{ backgroundColor: col.value }}
                >
                  {isActive && (
                    <Check
                      className="w-4 h-4 stroke-[3]"
                      style={{ color: getContrastColor(col.value) }}
                    />
                  )}
                </button>
              );
            })}

            <label className="relative w-9 h-9 rounded-full overflow-hidden border-2 border-dashed border-border cursor-pointer flex items-center justify-center text-muted-foreground text-sm font-bold hover:border-foreground transition-colors">
              +
              <input
                type="color"
                value={accent}
                onChange={(e) => updateAccent(e.target.value)}
                className="absolute inset-0 opacity-0 cursor-pointer"
              />
            </label>
          </div>
        </div>

        <p className="text-[11px] text-muted-foreground italic text-right pt-2">
          {t.settings.instantApplyNote}
        </p>
      </div>

      {/* Library Export Card (Signed-in cloud accounts only — export only) */}
      {isAuthenticated && (
        <div className="bg-card/80 border border-border/80 p-5 sm:p-6 rounded-3xl space-y-4 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-foreground font-semibold">
              <Download className="w-4 h-4 text-accent" />
              <h3>{t.settings.cloudExportTitle}</h3>
            </div>
            <span className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-accent/15 border border-accent/30 text-accent-text">
              {t.settings.recordCountBadge(localCounts.total)}
            </span>
          </div>

          <p className="text-xs text-muted-foreground leading-relaxed">
            {t.settings.cloudExportBody}
          </p>

          {backupMsg && (
            <div
              className={`p-3 rounded-xl text-xs border ${
                backupMsg.isError
                  ? "bg-red-50 text-red-700 border-red-200 dark:bg-red-950/50 dark:text-red-400 dark:border-red-900/50"
                  : "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-400 dark:border-emerald-900/50"
              }`}
            >
              {backupMsg.text}
            </div>
          )}

          <button
            type="button"
            onClick={handleExportJson}
            disabled={localCounts.total === 0}
            className="w-full sm:w-auto py-2.5 px-4 rounded-xl bg-accent text-accent-foreground text-xs font-bold transition hover:opacity-90 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Download className="w-4 h-4" />
            <span>{t.settings.exportBtn}</span>
          </button>
        </div>
      )}

      {/* Password Card (Signed-in cloud accounts only) */}
      {isAuthenticated && (
        <div className="bg-card/80 border border-border/80 p-5 sm:p-6 rounded-3xl space-y-4 shadow-sm">
          <div className="flex items-center gap-2 text-foreground font-semibold">
            <KeyRound className="w-4 h-4 text-accent" />
            <h3>{t.settings.passwordTitle}</h3>
          </div>

          <p className="text-xs text-muted-foreground leading-relaxed">
            {t.settings.passwordBody}
          </p>

          {passwordMsg && (
            <div
              className={`p-3 rounded-xl text-xs border ${
                passwordMsg.isError
                  ? "bg-red-50 text-red-700 border-red-200 dark:bg-red-950/50 dark:text-red-400 dark:border-red-900/50"
                  : "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-400 dark:border-emerald-900/50"
              }`}
            >
              {passwordMsg.text}
            </div>
          )}

          <button
            type="button"
            onClick={handleSendResetEmail}
            disabled={passwordLoading}
            className="w-full sm:w-auto py-2.5 px-4 rounded-xl border border-border bg-background hover:bg-muted text-foreground text-sm font-medium transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <Mail className="w-4 h-4 text-accent" />
            {passwordLoading
              ? t.settings.passwordSending
              : t.settings.passwordSendBtn}
          </button>
        </div>
      )}

      {/* About Card */}
      <div className="bg-card/80 border border-border/80 p-5 sm:p-6 rounded-3xl space-y-5 shadow-sm">
        <div className="flex items-center gap-2 text-foreground font-semibold">
          <Info className="w-4 h-4 text-accent" />
          <h3>{t.settings.aboutTitle}</h3>
        </div>

        <p className="text-xs text-muted-foreground leading-relaxed">
          {t.settings.aboutDescription}
        </p>

        <p className="text-xs text-muted-foreground leading-relaxed">
          {t.settings.aboutFeedbackNote}
        </p>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href="mailto:backstory@malionurlucan.com"
            className="px-3 py-2 rounded-xl border border-border bg-background hover:bg-muted text-foreground text-xs font-medium transition inline-flex items-center gap-1.5"
          >
            <Mail className="w-3.5 h-3.5 text-accent" />
            <span>{t.settings.aboutFeedbackEmail}</span>
          </a>

          <a
            href="https://github.com/malii0/Backstory/issues"
            target="_blank"
            rel="noopener noreferrer"
            className="px-3 py-2 rounded-xl border border-border bg-background hover:bg-muted text-foreground text-xs font-medium transition inline-flex items-center gap-1.5"
          >
            <span>{t.settings.aboutIssues}</span>
            <ExternalLink className="w-3 h-3 text-muted-foreground" />
          </a>
        </div>

        <a
          href="https://www.themoviedb.org/"
          target="_blank"
          rel="noopener noreferrer"
          className="flex flex-col sm:flex-row sm:items-center gap-3 p-3.5 rounded-2xl bg-background/60 border border-border/80 hover:border-border transition-colors"
        >
          <Image
            src="/tmdb-logo.svg"
            alt="TMDB Logo"
            width={72}
            height={16}
            unoptimized
            className="h-4 w-auto object-contain flex-shrink-0 self-start sm:self-center"
          />
          <span className="text-[11px] text-muted-foreground leading-relaxed">
            This product uses the TMDB API but is not endorsed or certified by
            TMDB.
          </span>
        </a>

        <div className="pt-2 border-t border-border/60 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onPrivacyClick}
            className="px-3 py-2 rounded-xl border border-border bg-background hover:bg-muted text-foreground text-xs font-medium transition inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-accent" />
            <span>{t.common.privacyLabel}</span>
          </button>

          <a
            href="https://github.com/malii0/Backstory"
            target="_blank"
            rel="noopener noreferrer"
            className="px-3 py-2 rounded-xl border border-border bg-background hover:bg-muted text-foreground text-xs font-medium transition inline-flex items-center gap-1.5"
          >
            <span>{t.settings.aboutGithub}</span>
            <ExternalLink className="w-3 h-3 text-muted-foreground" />
          </a>

          <a
            href="https://malionurlucan.com"
            target="_blank"
            rel="noopener noreferrer"
            className="px-3 py-2 rounded-xl border border-border bg-background hover:bg-muted text-foreground text-xs font-medium transition inline-flex items-center gap-1.5"
          >
            <span>{t.settings.aboutWebsite}</span>
            <ExternalLink className="w-3 h-3 text-muted-foreground" />
          </a>

          <a
            href="https://github.com/malii0/Backstory/blob/main/LICENSE"
            target="_blank"
            rel="noopener noreferrer"
            className="px-3 py-2 rounded-xl border border-border bg-background hover:bg-muted text-foreground text-xs font-medium transition inline-flex items-center gap-1.5"
          >
            <span>{t.settings.aboutLicense}</span>
            <ExternalLink className="w-3 h-3 text-muted-foreground" />
          </a>
        </div>
      </div>
    </div>
  );
}
