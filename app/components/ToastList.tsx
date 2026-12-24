"use client";

import React from "react";
import { CheckCircle2, AlertCircle, RotateCcw } from "lucide-react";
import { useI18n } from "@/lib/i18n";

export interface ToastItemData {
  id: string;
  message: string;
  type?: "success" | "error";
}

interface ToastListProps {
  toasts: ToastItemData[];
  onUndo: () => void;
  canUndo: boolean;
}

export default function ToastList({ toasts, onUndo, canUndo }: ToastListProps) {
  const { t } = useI18n();
  if (toasts.length === 0) return null;

  const latestToast = toasts[toasts.length - 1];

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-4 right-4 sm:right-auto sm:left-6 sm:bottom-6 z-40 flex justify-center sm:justify-start pointer-events-none"
    >
      <div
        key={latestToast.id}
        className="bg-card/95 backdrop-blur-md border border-border text-foreground text-xs px-3.5 py-2.5 rounded-2xl shadow-xl flex items-center gap-3 max-w-full sm:max-w-sm pointer-events-none"
      >
        <div className="flex items-center gap-2 min-w-0">
          {latestToast.type === "error" ? (
            <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 flex-shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
          )}
          <span className="truncate">{latestToast.message}</span>
        </div>
        {canUndo && (
          <button
            type="button"
            onClick={onUndo}
            className="pointer-events-auto bg-accent/15 hover:bg-accent/25 text-accent-text px-2.5 py-1 rounded-lg text-[11px] font-bold border border-accent/30 transition-all flex items-center gap-1 flex-shrink-0 ml-auto cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" /> {t.toasts.undo}
          </button>
        )}
      </div>
    </div>
  );
}
