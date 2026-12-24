"use client";

import React, { useState, useRef } from "react";
import { X } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { isUserNotFoundError, mapAuthError } from "@/lib/authErrors";
import { useDialog } from "@/hooks/useDialog";
import { useI18n } from "@/lib/i18n";
import Logo from "./Logo";

interface AuthModalProps {
  isOpen: boolean;
  onSuccess: (isNewUser?: boolean) => void;
  isInviteMode?: boolean;
  onClose?: () => void;
}

export default function AuthModal({
  isOpen,
  onSuccess,
  isInviteMode = false,
  onClose,
}: AuthModalProps) {
  const { lang, t } = useI18n();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [mode, setMode] = useState<
    "login" | "set_password" | "forgot_password"
  >(isInviteMode ? "set_password" : "login");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const [prevOpen, setPrevOpen] = useState(isOpen);
  const [prevInviteMode, setPrevInviteMode] = useState(isInviteMode);

  if (isOpen !== prevOpen || isInviteMode !== prevInviteMode) {
    setPrevOpen(isOpen);
    setPrevInviteMode(isInviteMode);
    setMode(isInviteMode ? "set_password" : "login");
    setError(null);
    setMessage(null);
  }

  const isMinLength = password.length >= 8;
  const hasUpper = /[A-Z]/.test(password);
  const hasLower = /[a-z]/.test(password);
  const hasNumber = /[0-9]/.test(password);
  const isPasswordValid = isMinLength && hasUpper && hasLower && hasNumber;

  const dialogRef = useRef<HTMLDivElement>(null);
  useDialog({
    isOpen,
    onClose: mode !== "set_password" ? onClose : undefined,
    containerRef: dialogRef,
  });

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) {
      setError(t.auth.notConfigured);
      return;
    }
    setLoading(true);
    setError(null);
    setMessage(null);

    try {
      if (mode === "forgot_password") {
        const redirectUrl =
          typeof window !== "undefined"
            ? `${window.location.origin}`
            : undefined;

        const { error: resetError } = await supabase.auth.resetPasswordForEmail(
          email,
          {
            redirectTo: redirectUrl,
          },
        );

        if (resetError) {
          if (!isUserNotFoundError(resetError)) {
            throw resetError;
          }
          if (process.env.NODE_ENV !== "production") {
            console.error(resetError);
          }
        }

        setMessage(t.auth.resetSent);
        setLoading(false);
      } else if (mode === "set_password") {
        if (!isPasswordValid) {
          setError(t.auth.passwordRulesError);
          setLoading(false);
          return;
        }

        if (password !== confirmPassword) {
          setError(t.auth.passwordMismatchError);
          setLoading(false);
          return;
        }

        const { error: updateError } = await supabase.auth.updateUser({
          password,
        });
        if (updateError) {
          throw updateError;
        }

        setMessage(t.auth.passwordUpdated);

        if (typeof window !== "undefined") {
          window.history.replaceState(null, "", window.location.pathname);
        }

        setTimeout(() => {
          setLoading(false);
          setPassword("");
          setConfirmPassword("");
          onSuccess(true);
        }, 1000);
      } else {
        const { error: loginError } = await supabase.auth.signInWithPassword({
          email,
          password,
        });

        if (loginError) {
          throw loginError;
        } else {
          setLoading(false);
          setPassword("");
          setConfirmPassword("");
          onSuccess(false);
        }
      }
    } catch (err: unknown) {
      if (process.env.NODE_ENV !== "production") {
        console.error(err);
      }
      setError(mapAuthError(err, lang));
      setLoading(false);
    }
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget && onClose && mode !== "set_password") {
          onClose();
        }
      }}
      className="motion-backdrop fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 dark:bg-black/80 backdrop-blur-md p-4"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="auth-modal-title"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="motion-modal w-full max-w-sm rounded-3xl bg-card p-6 border border-border shadow-2xl space-y-4 relative outline-none"
      >
        {onClose && mode !== "set_password" && (
          <button
            onClick={onClose}
            aria-label={t.common.close}
            className="absolute top-4 right-4 text-muted-foreground hover:text-foreground p-1"
          >
            <X className="w-4 h-4" />
          </button>
        )}

        <div className="text-center space-y-1">
          <Logo className="h-12 w-auto mx-auto mb-3" />
          <h2 id="auth-modal-title" className="text-xl font-bold text-foreground">
            {mode === "set_password"
              ? t.auth.titleSetPassword
              : mode === "forgot_password"
                ? t.auth.titleForgot
                : t.auth.titleLogin}
          </h2>
          <p className="text-xs text-muted-foreground">
            {mode === "set_password"
              ? t.auth.subtitleSetPassword
              : mode === "forgot_password"
                ? t.auth.subtitleForgot
                : t.auth.subtitleLogin}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 pt-2">
          {error && (
            <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 dark:text-red-400 dark:bg-red-950/50 dark:border-red-900/50 rounded-xl text-center">
              {error}
            </div>
          )}

          {message && (
            <div className="p-3 text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 dark:text-emerald-400 dark:bg-emerald-950/50 dark:border-emerald-900/50 rounded-xl text-center">
              {message}
            </div>
          )}

          {(mode === "login" || mode === "forgot_password") && (
            <div>
              <label className="block text-xs font-medium text-muted-foreground mb-1">
                {t.auth.emailLabel}
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-background border border-border rounded-xl text-sm text-foreground focus:outline-none focus:border-accent transition"
                placeholder={t.auth.emailPlaceholder}
              />
            </div>
          )}

          {(mode === "login" || mode === "set_password") && (
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-medium text-muted-foreground">
                  {mode === "set_password"
                    ? t.auth.newPasswordLabel
                    : t.auth.passwordLabel}
                </label>
                {mode === "login" && (
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setMessage(null);
                      setMode("forgot_password");
                    }}
                    className="text-[11px] text-accent-text hover:underline cursor-pointer"
                  >
                    {t.auth.forgotLink}
                  </button>
                )}
              </div>
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-background border border-border rounded-xl text-sm text-foreground focus:outline-none focus:border-accent transition"
                placeholder="••••••••"
              />
            </div>
          )}

          {mode === "set_password" && (
            <div className="space-y-1.5 p-3 rounded-xl bg-background/60 border border-border/80 text-[11px]">
              <p className="text-muted-foreground font-medium mb-1">
                {t.auth.passwordRulesTitle}
              </p>
              <ul className="space-y-1">
                <li
                  className={`flex items-center gap-1.5 transition-colors ${isMinLength ? "text-emerald-700 dark:text-emerald-400" : "text-muted-foreground"}`}
                >
                  <span>{isMinLength ? "✓" : "•"}</span> {t.auth.ruleMinLength}
                </li>
                <li
                  className={`flex items-center gap-1.5 transition-colors ${hasUpper && hasLower ? "text-emerald-700 dark:text-emerald-400" : "text-muted-foreground"}`}
                >
                  <span>{hasUpper && hasLower ? "✓" : "•"}</span>{" "}
                  {t.auth.ruleUpperLower}
                </li>
                <li
                  className={`flex items-center gap-1.5 transition-colors ${hasNumber ? "text-emerald-700 dark:text-emerald-400" : "text-muted-foreground"}`}
                >
                  <span>{hasNumber ? "✓" : "•"}</span> {t.auth.ruleNumber}
                </li>
              </ul>
            </div>
          )}

          {mode === "set_password" && (
            <div>
              <label className="block text-xs font-medium text-muted-foreground mb-1">
                {t.auth.confirmPasswordLabel}
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-background border border-border rounded-xl text-sm text-foreground focus:outline-none focus:border-accent transition"
                placeholder="••••••••"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={loading || (mode === "set_password" && !isPasswordValid)}
            className="w-full py-3 bg-accent text-accent-foreground font-bold rounded-xl text-xs transition disabled:opacity-50 mt-2 cursor-pointer disabled:cursor-not-allowed"
          >
            {loading
              ? t.auth.processing
              : mode === "set_password"
                ? t.auth.submitSetPassword
                : mode === "forgot_password"
                  ? t.auth.submitForgot
                  : t.auth.submitLogin}
          </button>

          {mode === "forgot_password" && (
            <button
              type="button"
              onClick={() => {
                setError(null);
                setMessage(null);
                setMode("login");
              }}
              className="w-full text-center text-xs text-muted-foreground hover:text-foreground transition cursor-pointer pt-1"
            >
              {t.auth.backToLogin}
            </button>
          )}
        </form>
      </div>
    </div>
  );
}