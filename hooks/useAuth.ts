"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { supabase, isSupabaseConfigured } from "@/lib/supabase";
import {
  clearPerUserSessionStorage,
  clearOfflineLogCaches,
} from "@/lib/sessionCleanup";

const LOCAL_MODE_STORAGE_KEY = "backstory_local_mode";

function checkIsInviteOrRecovery() {
  if (typeof window === "undefined" || !isSupabaseConfigured) return false;
  const hashParams = new URLSearchParams(window.location.hash.substring(1));
  const type = hashParams.get("type");
  return type === "invite" || type === "recovery";
}

function readLocalModeFlag(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return localStorage.getItem(LOCAL_MODE_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function writeLocalModeFlag(enabled: boolean) {
  if (typeof window === "undefined") return;
  try {
    if (enabled) {
      localStorage.setItem(LOCAL_MODE_STORAGE_KEY, "1");
    } else {
      localStorage.removeItem(LOCAL_MODE_STORAGE_KEY);
    }
  } catch {}
}

export function useAuth() {
  const [userId, setUserId] = useState<string | undefined>(undefined);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [isLocalMode, setIsLocalMode] = useState<boolean>(false);
  const [isAuthLoading, setIsAuthLoading] = useState<boolean>(true);

  const [initialInviteOrRecovery] = useState<boolean>(checkIsInviteOrRecovery);
  const initialInviteOrRecoveryRef = useRef<boolean>(initialInviteOrRecovery);

  const [isInviteMode, setIsInviteMode] = useState<boolean>(
    initialInviteOrRecovery,
  );
  const [isAuthModalOpen, setIsAuthModalOpen] = useState<boolean>(
    initialInviteOrRecovery,
  );
  const [isRecoveryFlow, setIsRecoveryFlow] = useState<boolean>(
    initialInviteOrRecovery,
  );

  const isRecoveryFlowRef = useRef<boolean>(initialInviteOrRecovery);
  const prevUserIdRef = useRef<string | undefined>(undefined);

  const setRecoveryFlowState = useCallback((val: boolean) => {
    isRecoveryFlowRef.current = val;
    setIsRecoveryFlow(val);
  }, []);

  useEffect(() => {
    if (!supabase) {
      const initSelfHostedLocalMode = async () => {
        setIsAuthenticated(false);
        setUserId(undefined);
        setIsLocalMode(true);
        setIsAuthModalOpen(false);
        setIsAuthLoading(false);
      };
      void initSelfHostedLocalMode();
      return;
    }

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (event === "PASSWORD_RECOVERY") {
        clearPerUserSessionStorage();
        if (prevUserIdRef.current) {
          clearOfflineLogCaches({ onlyUserId: prevUserIdRef.current });
          prevUserIdRef.current = undefined;
        }
        setRecoveryFlowState(true);
        setIsInviteMode(true);
        setIsAuthModalOpen(true);
        setIsAuthenticated(false);
        setIsLocalMode(false);
        setUserId(undefined);
        setIsAuthLoading(false);
        return;
      }

      if (session) {
        if (initialInviteOrRecoveryRef.current || isRecoveryFlowRef.current) {
          setRecoveryFlowState(true);
          setIsInviteMode(true);
          setIsAuthModalOpen(true);
          setIsAuthenticated(false);
          setIsLocalMode(false);
          setUserId(undefined);
        } else {
          const nextUserId = session.user.id;
          if (
            prevUserIdRef.current &&
            prevUserIdRef.current !== nextUserId
          ) {
            clearPerUserSessionStorage();
            clearOfflineLogCaches({ onlyUserId: prevUserIdRef.current });
          }
          prevUserIdRef.current = nextUserId;
          writeLocalModeFlag(false);
          setIsLocalMode(false);
          setIsAuthenticated(true);
          setUserId(nextUserId);
        }
      } else {
        const hadUser = Boolean(prevUserIdRef.current);
        prevUserIdRef.current = undefined;
        setIsAuthenticated(false);
        setUserId(undefined);
        clearPerUserSessionStorage();
        if (hadUser) {
          clearOfflineLogCaches();
        }
        if (!initialInviteOrRecoveryRef.current && !isRecoveryFlowRef.current) {
          if (readLocalModeFlag()) {
            setIsLocalMode(true);
            setIsAuthModalOpen(false);
          } else {
            setIsLocalMode(false);
            setIsAuthModalOpen(true);
          }
        }
      }
      setIsAuthLoading(false);
    });

    return () => {
      subscription.unsubscribe();
    };
  }, [setRecoveryFlowState]);

  const enterLocalMode = useCallback(() => {
    writeLocalModeFlag(true);
    setIsLocalMode(true);
    setIsAuthModalOpen(false);
  }, []);

  const exitLocalMode = useCallback(() => {
    if (!isSupabaseConfigured) return;
    writeLocalModeFlag(false);
    setIsLocalMode(false);
    setIsAuthModalOpen(true);
  }, []);

  const finishRecoveryFlow = useCallback(async () => {
    if (!supabase) return;
    const {
      data: { session },
    } = await supabase.auth.getSession();
    const nextUserId = session?.user?.id;
    if (prevUserIdRef.current && prevUserIdRef.current !== nextUserId) {
      clearPerUserSessionStorage();
      clearOfflineLogCaches({ onlyUserId: prevUserIdRef.current });
    }
    prevUserIdRef.current = nextUserId;
    writeLocalModeFlag(false);
    setRecoveryFlowState(false);
    setIsInviteMode(false);
    setIsAuthModalOpen(false);
    setIsLocalMode(false);
    setIsAuthenticated(true);
    setUserId(nextUserId);
  }, [setRecoveryFlowState]);

  const handleLogout = async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    prevUserIdRef.current = undefined;
    clearPerUserSessionStorage();
    clearOfflineLogCaches();
    writeLocalModeFlag(false);
    setUserId(undefined);
    setIsAuthenticated(false);
    setIsLocalMode(false);
    setRecoveryFlowState(false);
    setIsInviteMode(false);
    setIsAuthModalOpen(true);
  };

  return {
    userId,
    isAuthenticated,
    isLocalMode,
    isSupabaseConfigured,
    isAuthLoading,
    isAuthModalOpen,
    isInviteMode,
    isRecoveryFlow,
    setIsAuthModalOpen,
    setIsInviteMode,
    enterLocalMode,
    exitLocalMode,
    finishRecoveryFlow,
    handleLogout,
  };
}
