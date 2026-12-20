"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { AnimatePresence, motion } from "motion/react";
import { toast } from "sonner";
import { Volume2, VolumeX, Swords } from "lucide-react";
import { BattleSetup } from "@/components/battles/battle-setup";
import { BattleIntro } from "@/components/battles/battle-intro";
import { BattleRounds } from "@/components/battles/battle-rounds";
import { BattleReport } from "@/components/battles/battle-report";
import { BattleMatchmakingSkeleton } from "@/components/battles/battle-skeleton";
import { BattleHistoryList, type HistoricalBattle } from "@/components/battles/battle-history-list";
import { BattleQueueDialog } from "@/components/battles/battle-queue-dialog";
import { useCurrentUser } from "@/hooks/api/use-auth";
import { Button } from "@/components/ui/button";
import { BotSelector } from "@/components/battles/bot-selector";
import { type BotArchetype, type BotDevData, botToDevData } from "@/lib/bot-archetypes";
import { resolveBattlePlayerLevel } from "@/lib/battles/underdog-bonus";

type BattlePhase = "SETUP" | "INTRO" | "ROUNDS" | "REPORT";

type BattlePlayerStats = BotDevData["stats"];
type BattlePlayerData = BotDevData & { level?: number };

function readInitialUrlBattleParams(): { p1: string; opponent: string; battleType: string } {
  if (typeof window === "undefined") {
    return { p1: "", opponent: "", battleType: "Overall Battle" };
  }
  const params = new URLSearchParams(window.location.search);
  return {
    p1: params.get("p1")?.trim() || "",
    opponent: (params.get("p2") || params.get("opponent") || params.get("vs"))?.trim() || "",
    battleType: params.get("type")?.trim() || "Overall Battle",
  };
}

export default function BattlesPage() {
  const { data: currentUser, isLoading: isCurrentUserLoading } = useCurrentUser();
  const [phase, setPhase] = useState<BattlePhase>("SETUP");
  const [ghostBattleData, setGhostBattleData] = useState<{
    p1: BattlePlayerData;
    p2: BattlePlayerData;
    battleType: string;
    selectedBot?: BotArchetype;
  } | null>(null);
  const [setupUsernames, setSetupUsernames] = useState<{ p1: string; p2: string; battleType: string } | null>(null);
  const [selectedBot, setSelectedBot] = useState<BotArchetype | null>(null);
  const [isIntroFinished, setIsIntroFinished] = useState(false);
  const [battleHistory, setBattleHistory] = useState<HistoricalBattle[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const saved = localStorage.getItem("devbattle_battle_history");
      return saved ? (JSON.parse(saved) as HistoricalBattle[]) : [];
    } catch {
      return [];
    }
  });
  const [isQueueOpen, setIsQueueOpen] = useState(false);
  const [focusSetupOnReturn, setFocusSetupOnReturn] = useState(false);
  const urlBattleStartedRef = useRef(false);

  const urlParams = readInitialUrlBattleParams();
  const initialP1 = urlParams.p1 || currentUser?.username || "";
  const initialP2 = urlParams.opponent;

  const saveBattleToHistory = (
    p1: BattlePlayerData,
    p2: BattlePlayerData,
    battleType: string,
    bot?: BotArchetype,
  ) => {
    try {
      const calc = (s?: BattlePlayerStats) =>
        (s?.totalCommits || 0) * 1 +
        (s?.totalPRs || 0) * 5 +
        (s?.totalStars || 0) * 10 +
        (s?.followers || 0) * 2 +
        (s?.streak || 0) * 5;

      const p1Score = p1?.score || calc(p1?.stats) || 85;
      const p2Score = p2?.score || calc(p2?.stats) || 70;
      const winner = p1Score > p2Score ? "p1" : p1Score < p2Score ? "p2" : "draw";
      let xpChange = Math.abs(Math.round((p1Score - p2Score) * 0.15)) + 15;

      // Winning against a harder AI bot awards scaled XP
      if (battleType === "AI Battle" && bot) {
        xpChange = Math.round(xpChange * bot.xpMultiplier);
      }

      const newRecord: HistoricalBattle = {
        id: `battle-${Date.now()}`,
        player1: p1,
        player2: p2,
        battleType,
        winner,
        p1Score,
        p2Score,
        xpChange,
        createdAt: new Date().toISOString(),
      };

      setBattleHistory((prev) => {
        const updated = [newRecord, ...prev.filter((b) => b.id !== newRecord.id)].slice(0, 20);
        if (typeof window !== "undefined") {
          localStorage.setItem("devbattle_battle_history", JSON.stringify(updated));
        }
        return updated;
      });
    } catch (e) {
      console.error("Error saving battle history:", e);
    }
  };

  // Global sound effects mute toggle
  const [isMuted, setIsMuted] = useState<boolean>(() => {
    if (typeof window !== "undefined") {
      return localStorage.getItem("devbattle_sound_muted") === "true";
    }
    return false;
  });

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      if (typeof window !== "undefined") {
        localStorage.setItem("devbattle_sound_muted", String(next));
      }
      toast(next ? "Sound effects muted" : "Sound effects enabled", {
        icon: next ? "🔇" : "🔊",
        duration: 2000,
      });
      return next;
    });
  }, []);

  const startGhostBattle = useCallback(async (p1: string, p2: string, battleType: string, bot?: BotArchetype) => {
    setSetupUsernames({ p1, p2, battleType });
    setIsIntroFinished(false);
    setPhase("INTRO");

    try {
      let p1Data: BattlePlayerData;
      let p2Data: BattlePlayerData;

      if (battleType === "AI Battle" && bot) {
        const res1 = await fetch(`/api/github/developer?username=${encodeURIComponent(p1)}`);
        if (!res1.ok) {
          throw new Error("Could not find the GitHub user.");
        }
        p1Data = (await res1.json()) as BattlePlayerData;
        p2Data = botToDevData(bot) as unknown as BattlePlayerData;
      } else {
        const [res1, res2] = await Promise.all([
          fetch(`/api/github/developer?username=${encodeURIComponent(p1)}`),
          fetch(`/api/github/developer?username=${encodeURIComponent(p2)}`),
        ]);

        if (!res1.ok || !res2.ok) {
          throw new Error("Could not find one or both GitHub users.");
        }

        p1Data = (await res1.json()) as BattlePlayerData;
        p2Data = (await res2.json()) as BattlePlayerData;
      }

      setGhostBattleData({
        p1: p1Data,
        p2: p2Data,
        battleType,
        selectedBot: battleType === "AI Battle" ? bot : undefined,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to initiate battle.";
      toast.error(message);
      setPhase("SETUP");
    }
  }, []);

  // Consolidated deep-link / shared battle URL initialization effect
  useEffect(() => {
    if (urlBattleStartedRef.current || phase !== "SETUP") {
      return;
    }
    const { p1: explicitP1, opponent, battleType } = readInitialUrlBattleParams();
    if (!opponent) {
      return;
    }
    if (!explicitP1 && isCurrentUserLoading) {
      return;
    }
    const resolvedP1 = explicitP1 || currentUser?.username;
    if (!resolvedP1) {
      return;
    }

    urlBattleStartedRef.current = true;
    const timer = window.setTimeout(() => {
      if (explicitP1) {
        toast.info(`Loading shared battle: ${resolvedP1} vs ${opponent}`, {
          description: "Initiating live developer metrics comparison...",
        });
      }
      void startGhostBattle(resolvedP1, opponent, battleType);
    }, 0);

    return () => window.clearTimeout(timer);
  }, [currentUser?.username, isCurrentUserLoading, phase, startGhostBattle]);

  const handleIntroComplete = () => {
    setIsIntroFinished(true);
  };

  const effectivePhase: BattlePhase =
    phase === "INTRO" && isIntroFinished && ghostBattleData ? "ROUNDS" : phase;

  return (
    <div className="w-full relative min-h-[calc(100vh-80px)]">
      {/* Top Battle Header with Global Controls */}
      <div className="w-full flex items-center justify-between pb-6 border-b border-border/40 mb-6">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary">
            <Swords className="w-4 h-4" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-foreground flex items-center gap-2">
              DevBattle Arena
            </h1>
            <p className="text-xs text-muted-foreground">
              1v1 Head-to-Head Developer Face-Off
            </p>
          </div>
        </div>

        {/* Global Sound Effects Mute Toggle Button */}
        <button
          onClick={toggleMute}
          aria-pressed={isMuted}
          className="flex items-center gap-2 px-3 py-1.5 rounded-xl border border-border bg-card/60 backdrop-blur-md hover:bg-accent text-xs font-medium transition-all shadow-sm active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          title={isMuted ? "Sound effects currently muted (click to unmute)" : "Sound effects enabled (click to mute)"}
          aria-label={isMuted ? "Sound effects muted" : "Sound effects enabled"}
        >
          {isMuted ? (
            <>
              <VolumeX className="w-4 h-4 text-muted-foreground" />
              <span className="text-muted-foreground hidden sm:inline">Muted</span>
            </>
          ) : (
            <>
              <Volume2 className="w-4 h-4 text-emerald-400" />
              <span className="text-foreground hidden sm:inline">Sound On</span>
            </>
          )}
        </button>
      </div>

      <AnimatePresence initial={false}>
        {effectivePhase === "SETUP" && (
          <motion.div
            key="setup"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            className="space-y-6"
          >
            <div className="flex justify-end">
              <Button
                onClick={() => setIsQueueOpen(true)}
                className="flex items-center gap-2 bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-500 hover:to-red-500 text-white font-bold py-2.5 px-5 rounded-2xl shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <Swords className="w-4 h-4" />
                <span>Quick Matchmaking Queue</span>
              </Button>
            </div>

            <BattleSetup
              onStart={startGhostBattle}
              initialPlayer1={initialP1}
              initialPlayer2={initialP2}
              player1Level={currentUser?.rating?.level ?? (currentUser?.rating?.overall ? resolveBattlePlayerLevel({ score: currentUser.rating.overall }) : undefined)}
              player2Level={selectedBot ? Math.max(2, selectedBot.difficultyRating * 2) : undefined}
              focusFirstInput={focusSetupOnReturn}
            />

            <BotSelector onSelect={setSelectedBot} />

            <BattleHistoryList
              battles={battleHistory}
              onReplay={(battle) => {
                setGhostBattleData({
                  p1: battle.player1,
                  p2: battle.player2,
                  battleType: battle.battleType,
                });
                setPhase("REPORT");
              }}
              onStartNew={() => {
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
            />
          </motion.div>
        )}

        {effectivePhase === "INTRO" && setupUsernames && !isIntroFinished && (
          <BattleIntro
            key="intro"
            p1Username={setupUsernames.p1}
            p2Username={setupUsernames.p2}
            p1Level={
              ghostBattleData
                ? resolveBattlePlayerLevel(ghostBattleData.p1)
                : currentUser?.rating?.level
            }
            p2Level={
              ghostBattleData
                ? resolveBattlePlayerLevel(ghostBattleData.p2)
                : selectedBot
                  ? Math.max(2, selectedBot.difficultyRating * 2)
                  : undefined
            }
            selectedBot={selectedBot}
            isBotBattle={setupUsernames.battleType === "AI Battle"}
            onIntroComplete={handleIntroComplete}
          />
        )}

        {effectivePhase === "INTRO" && setupUsernames && isIntroFinished && !ghostBattleData && (
          <motion.div
            key="matchmaking-skeleton"
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.98 }}
            className="pt-6"
          >
            <BattleMatchmakingSkeleton
              p1Username={setupUsernames.p1}
              p2Username={setupUsernames.p2}
              battleType={setupUsernames.battleType}
            />
          </motion.div>
        )}

        {effectivePhase === "ROUNDS" && ghostBattleData && (
          <motion.div
            key="rounds"
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, y: -50 }}
          >
            <BattleRounds
              player1={ghostBattleData.p1}
              player2={ghostBattleData.p2}
              battleType={ghostBattleData.battleType}
              isMuted={isMuted}
              selectedBot={ghostBattleData.selectedBot}
              isBotBattle={ghostBattleData.battleType === "AI Battle"}
              onComplete={() => {
                saveBattleToHistory(ghostBattleData.p1, ghostBattleData.p2, ghostBattleData.battleType, ghostBattleData.selectedBot);
                setPhase("REPORT");
              }}
            />
          </motion.div>
        )}

        {effectivePhase === "REPORT" && ghostBattleData && (
          <motion.div
            key="report"
            initial={{ opacity: 0, y: 50 }}
            animate={{ opacity: 1, y: 0 }}
            className="pt-4"
          >
            <BattleReport
              player1={ghostBattleData.p1}
              player2={ghostBattleData.p2}
              battleType={ghostBattleData.battleType}
              isMuted={isMuted}
              selectedBot={ghostBattleData.selectedBot}
              onToggleMute={toggleMute}
              onRematch={() => {
                setGhostBattleData(null);
                setSetupUsernames(null);
                setFocusSetupOnReturn(true);
                setPhase("SETUP");
              }}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Real-time Matchmaking Queue Dialog */}
      <BattleQueueDialog
        isOpen={isQueueOpen}
        onClose={() => setIsQueueOpen(false)}
        currentUser={currentUser}
        onMatchFound={(opponent) => {
          setIsQueueOpen(false);
          if (!currentUser?.username) {
            toast.error("Sign in to launch a quick match.");
            return;
          }
          startGhostBattle(
            currentUser.username,
            opponent.username,
            "overall"
          );
        }}
      />
    </div>
  );
}
