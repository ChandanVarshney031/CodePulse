"use client";

import { useState } from "react";
import { Layers, Link2, Unlink } from "lucide-react";
import { toast } from "sonner";
import { useCurrentUser } from "@/hooks/api/use-auth";
import { useLinkedStackOverflowId } from "@/hooks/use-stackoverflow-link";
import { isValidStackOverflowUserId } from "@/lib/analytics/stackoverflow";

export function StackOverflowLinkSection() {
  const { data: currentUser } = useCurrentUser();
  const {
    stackOverflowUserId,
    isMutating,
    linkAccount,
    unlinkAccount,
  } = useLinkedStackOverflowId(currentUser?.id);
  const [inputId, setInputId] = useState("");

  const handleLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidStackOverflowUserId(inputId)) {
      toast.error("Enter a valid numeric Stack Overflow user ID.");
      return;
    }
    try {
      await linkAccount(inputId);
      toast.success("Stack Overflow account linked.");
      setInputId("");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Unable to link Stack Overflow ID.",
      );
    }
  };

  const handleUnlink = async () => {
    await unlinkAccount();
    toast.success("Stack Overflow account unlinked.");
  };

  return (
    <div
      data-testid="stackoverflow-link-section"
      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-white/[0.03] border border-white/[0.06]"
    >
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-amber-500/10 flex items-center justify-center text-amber-400 shrink-0">
          <Layers className="w-5 h-5" />
        </div>
        <div>
          <div className="text-sm font-medium">Stack Overflow</div>
          <div className="text-xs text-muted-foreground">
            {stackOverflowUserId
              ? `Linked account ID #${stackOverflowUserId}`
              : "Link your numeric Stack Overflow user ID to display reputation and top tags"}
          </div>
        </div>
      </div>

      {stackOverflowUserId ? (
        <button
          type="button"
          onClick={handleUnlink}
          disabled={isMutating}
          className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-medium bg-rose-500/10 text-rose-400 hover:bg-rose-500/20 transition-colors shrink-0"
        >
          <Unlink className="w-3.5 h-3.5" />
          Unlink
        </button>
      ) : (
        <form onSubmit={handleLink} className="flex items-center gap-2">
          <input
            type="text"
            inputMode="numeric"
            placeholder="User ID (e.g. 22656)"
            aria-label="Stack Overflow User ID"
            value={inputId}
            onChange={(e) => setInputId(e.target.value)}
            className="w-40 px-3 py-1.5 rounded-lg border border-white/10 bg-black/30 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-amber-500/40"
          />
          <button
            type="submit"
            disabled={isMutating || !inputId.trim()}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium bg-amber-500/15 text-amber-300 hover:bg-amber-500/25 disabled:opacity-50 transition-colors"
          >
            <Link2 className="w-3.5 h-3.5" />
            Link
          </button>
        </form>
      )}
    </div>
  );
}
