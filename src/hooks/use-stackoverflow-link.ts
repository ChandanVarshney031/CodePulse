"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { apiClient, extractData } from "@/lib/api-client";
import {
  STACKOVERFLOW_LINK_EVENT,
  isValidStackOverflowUserId,
  readLinkedStackOverflowId,
  writeLinkedStackOverflowId,
} from "@/lib/analytics/stackoverflow";

function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(STACKOVERFLOW_LINK_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(STACKOVERFLOW_LINK_EVENT, callback);
  };
}

function getClientSnapshot(): string | null {
  return readLinkedStackOverflowId();
}

function getServerSnapshot(): string | null {
  return null;
}

export function useLinkedStackOverflowId(authenticatedUserId?: string | null) {
  const localId = useSyncExternalStore(
    subscribe,
    getClientSnapshot,
    getServerSnapshot,
  );
  const [isMutating, setIsMutating] = useState(false);

  useEffect(() => {
    if (!authenticatedUserId) return;
    let cancelled = false;
    async function syncFromServer() {
      try {
        const res = await apiClient.get("/settings/stackoverflow");
        const data = extractData<{ stackOverflowUserId?: string | null }>(res);
        if (
          !cancelled &&
          data &&
          "stackOverflowUserId" in data &&
          data.stackOverflowUserId !== undefined
        ) {
          writeLinkedStackOverflowId(data.stackOverflowUserId ?? null);
        }
      } catch {
        // Keep local linked state when backend settings endpoint is unavailable
      }
    }
    void syncFromServer();
    return () => {
      cancelled = true;
    };
  }, [authenticatedUserId]);

  const linkAccount = useCallback(async (userId: string) => {
    const trimmed = userId.trim();
    if (!isValidStackOverflowUserId(trimmed)) {
      throw new Error("Please enter a valid numeric Stack Overflow user ID.");
    }
    setIsMutating(true);
    try {
      try {
        await apiClient.put("/settings/stackoverflow", {
          stackOverflowUserId: trimmed,
        });
      } catch {
        // Fall back to local persistence if backend session isn't active
      }
      writeLinkedStackOverflowId(trimmed);
      return trimmed;
    } finally {
      setIsMutating(false);
    }
  }, []);

  const unlinkAccount = useCallback(async () => {
    setIsMutating(true);
    try {
      try {
        await apiClient.delete("/settings/stackoverflow");
      } catch {
        // Fall back to local removal if backend session isn't active
      }
      writeLinkedStackOverflowId(null);
    } finally {
      setIsMutating(false);
    }
  }, []);

  return {
    stackOverflowUserId: localId,
    isMutating,
    linkAccount,
    unlinkAccount,
  };
}
