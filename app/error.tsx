"use client";

import { useEffect } from "react";
import { readSavedLang, getBrowserLang, TRANSLATIONS } from "@/lib/i18n";

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Next.js App Error:", error);
  }, [error]);

  const lang = readSavedLang() ?? getBrowserLang();
  const t = TRANSLATIONS[lang];

  return (
    <div className="flex min-h-[400px] flex-col items-center justify-center p-6 text-center">
      <div className="w-full max-w-md rounded-3xl bg-card p-8 border border-border shadow-2xl space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-red-500/10 border border-red-500/25 flex items-center justify-center text-red-700 dark:text-red-400 font-bold text-xl mx-auto mb-2">
          !
        </div>

        <h2 className="text-lg font-bold text-foreground">
          {t.errors.boundaryTitle}
        </h2>

        <p className="text-xs text-muted-foreground max-w-xs mx-auto leading-relaxed">
          {t.errors.boundaryBody}
        </p>

        <button
          type="button"
          onClick={() => reset()}
          className="w-full py-2.5 bg-accent hover:opacity-80 text-accent-foreground font-bold rounded-xl text-xs transition cursor-pointer mt-2"
        >
          {t.common.retry}
        </button>
      </div>
    </div>
  );
}
