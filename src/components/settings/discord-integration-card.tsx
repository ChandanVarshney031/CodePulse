"use client";

import { Loader2, MessageSquare, Unlink } from "lucide-react";
import { toast } from "sonner";
import { useHasAuthToken } from "@/hooks/api/use-auth";
import {
  useDiscordIntegrationStatus,
  useRevokeDiscordIntegration,
  useStartDiscordOAuth,
} from "@/hooks/api/use-discord-integration";

export function DiscordIntegrationCard() {
  const hasAuthToken = useHasAuthToken();
  const { data: status, isLoading } = useDiscordIntegrationStatus(hasAuthToken);
  const startOAuth = useStartDiscordOAuth();
  const revokeLink = useRevokeDiscordIntegration();

  const handleConnect = async () => {
    try {
      const result = await startOAuth.mutateAsync();
      window.location.assign(result.authorizeUrl);
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Unable to start Discord OAuth.";
      toast.error(message);
    }
  };

  const handleRevoke = async () => {
    try {
      await revokeLink.mutateAsync();
      toast.success("Discord account unlinked from CodePulse.");
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Failed to disconnect Discord.";
      toast.error(message);
    }
  };

  const isLinked = Boolean(status?.linked);
  const displayHandle = status?.discordGlobalName
    ? `${status.discordGlobalName} (@${status.discordUsername})`
    : status?.discordUsername
      ? `@${status.discordUsername}`
      : null;

  return (
    <div
      data-testid="discord-integration-card"
      className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl bg-white/[0.03] border border-white/[0.06]"
    >
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-indigo-500/15 text-indigo-400 flex items-center justify-center">
          <MessageSquare className="w-5 h-5" />
        </div>
        <div>
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium">Discord</span>
            {isLinked && (
              <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                Connected
              </span>
            )}
          </div>
          <div className="text-xs text-muted-foreground">
            {isLinked && displayHandle
              ? `Linked as ${displayHandle} for /rank, /stats & /battle commands`
              : "Link Discord to use /rank, /stats, and /battle slash commands"}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2">
        {isLoading ? (
          <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
        ) : isLinked ? (
          <button
            type="button"
            onClick={() => void handleRevoke()}
            disabled={revokeLink.isPending}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium bg-rose-500/10 text-rose-400 border border-rose-500/20 hover:bg-rose-500/20 transition-colors cursor-pointer disabled:opacity-50"
          >
            {revokeLink.isPending ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Unlink className="w-3.5 h-3.5" />
            )}
            Disconnect
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void handleConnect()}
            disabled={!hasAuthToken || startOAuth.isPending}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-medium bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 hover:bg-indigo-500/30 transition-colors cursor-pointer disabled:opacity-50"
          >
            {startOAuth.isPending && (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            )}
            Connect Discord
          </button>
        )}
      </div>
    </div>
  );
}
