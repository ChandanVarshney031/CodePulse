"use client";

import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { Bot, Crown, Sparkles } from "lucide-react";
import { DeveloperAvatar } from "@/components/leaderboard/developer-avatar";
import { evaluatePreBattleUnderdogPreview } from "@/lib/battles/underdog-bonus";

interface BattleIntroProps {
  p1Username: string;
  p2Username: string;
  p1Level?: number;
  p2Level?: number;
  selectedBot?: { name: string; avatar: string; banter: string[]; difficulty: string; color: string } | null;
  isBotBattle?: boolean;
  onIntroComplete: () => void;
  initialCountdown?: number;
}

const STEPS = [
  "Loading GitHub Data...",
  "Loading Contributions...",
  "Loading Repositories...",
  "Preparing Battle...",
  "⚔️ Battle Begins",
];

export function BattleIntro({
  p1Username,
  p2Username,
  p1Level,
  p2Level,
  selectedBot,
  isBotBattle = false,
  onIntroComplete,
  initialCountdown = 3,
}: BattleIntroProps) {
  const [stepIndex, setStepIndex] = useState(0);
  const [countdownSeconds, setCountdownSeconds] = useState(initialCountdown);

  useEffect(() => {
    if (stepIndex < STEPS.length - 1) {
      const timer = setTimeout(() => {
        setStepIndex((prev) => prev + 1);
      }, 800);
      return () => clearTimeout(timer);
    } else {
      const startTime = Date.now();
      const totalDurationMs = initialCountdown * 1000;

      const interval = setInterval(() => {
        const elapsed = Date.now() - startTime;
        const remaining = Math.max(0, Math.ceil((totalDurationMs - elapsed) / 1000));
        setCountdownSeconds(remaining);
      }, 100);

      const redirectTimer = setTimeout(() => {
        setCountdownSeconds(0);
        onIntroComplete();
      }, totalDurationMs);

      return () => {
        clearInterval(interval);
        clearTimeout(redirectTimer);
      };
    }
  }, [stepIndex, initialCountdown, onIntroComplete]);

  const trashTalk = selectedBot?.banter?.[stepIndex % selectedBot.banter.length];
  const underdogPreview =
    typeof p1Level === "number" && typeof p2Level === "number"
      ? evaluatePreBattleUnderdogPreview({ player1Level: p1Level, player2Level: p2Level })
      : null;
  const underdogHandle =
    underdogPreview?.underdogSide === "player1"
      ? p1Username
      : underdogPreview?.underdogSide === "player2"
        ? p2Username
        : null;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, scale: 1.1 }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-background/95 backdrop-blur-md"
    >
      <div className="text-center">
        <div className="flex items-center justify-center gap-12 mb-12">
          {/* Avatar placeholders or actual avatars if fetched already, but since they might be fetching, we show usernames or placeholder avatars */}
          <motion.div
            initial={{ x: -50, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            className="flex flex-col items-center"
          >
            <div className="w-24 h-24 rounded-2xl bg-muted border border-border flex items-center justify-center mb-4 overflow-hidden relative">
               <Skeleton className="absolute inset-0 rounded-2xl" />
               <DeveloperAvatar
                 username={p1Username}
                 avatarUrl={`https://github.com/${p1Username}.png`}
                 size={96}
                 className="w-full h-full object-cover relative z-10"
               />
            </div>
            <span className="font-semibold text-lg">@{p1Username}</span>
          </motion.div>

          {isBotBattle && selectedBot ? (
            <>
              <motion.div
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                transition={{ delay: 0.3, type: "spring" }}
                className="flex flex-col items-center gap-2"
              >
                <div className="w-24 h-24 rounded-2xl bg-muted border border-border flex items-center justify-center mb-2 overflow-hidden relative shadow-xl">
                   <DeveloperAvatar
                     username={selectedBot.name}
                     name={selectedBot.name}
                     avatarUrl={selectedBot.avatar}
                     size={96}
                     className="w-full h-full object-cover relative z-10"
                   />
                   <div className="absolute -top-2 -right-2 w-8 h-8 bg-amber-400 rounded-full flex items-center justify-center border-4 border-background shadow-lg text-black">
                     <Crown className="w-4 h-4 fill-current" />
                   </div>
                </div>
                <span className="font-semibold text-lg">{selectedBot.name}</span>
                <span className={`text-xs font-bold uppercase tracking-wider ${selectedBot.color}`}>
                  {selectedBot.difficulty.charAt(0).toUpperCase() + selectedBot.difficulty.slice(1)}
                </span>
              </motion.div>

              <motion.div
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: 0.6 }}
                className="flex flex-col items-center gap-1"
              >
                <Bot className="w-5 h-5 text-muted-foreground" />
                <span className="text-sm italic text-muted-foreground">&quot;{trashTalk}&quot;</span>
              </motion.div>
            </>
          ) : (
            <>
              <motion.div
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                transition={{ delay: 0.3, type: "spring" }}
                className="text-4xl font-black italic text-muted-foreground"
              >
                VS
              </motion.div>

              <motion.div
                initial={{ x: 50, opacity: 0 }}
                animate={{ x: 0, opacity: 1 }}
                className="flex flex-col items-center"
              >
                <div className="w-24 h-24 rounded-2xl bg-muted border border-border flex items-center justify-center mb-4 overflow-hidden relative">
                   <Skeleton className="absolute inset-0 rounded-2xl" />
                   <DeveloperAvatar
                     username={p2Username}
                     avatarUrl={`https://github.com/${p2Username}.png`}
                     size={96}
                     className="w-full h-full object-cover relative z-10"
                   />
                </div>
                <span className="font-semibold text-lg">@{p2Username}</span>
              </motion.div>
            </>
          )}
        </div>

        <div
          role="status"
          aria-live="polite"
          className="h-8 relative overflow-hidden flex items-center justify-center"
        >
          <AnimatePresence>
            <motion.div
              key={stepIndex}
              initial={{ y: 20, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: -20, opacity: 0 }}
              transition={{ duration: 0.3 }}
              className={cn(
                "text-lg font-medium tracking-wide flex items-center justify-center gap-2",
                stepIndex === STEPS.length - 1 ? "text-primary text-2xl font-bold" : "text-muted-foreground"
              )}
            >
              <span>{STEPS[stepIndex]}</span>
              {stepIndex === STEPS.length - 1 && (
                <span
                  data-testid="arena-countdown-timer"
                  className="inline-flex items-center justify-center min-w-[2.5rem] px-2 py-0.5 rounded-full bg-primary/10 border border-primary/20 text-primary text-sm font-mono font-bold shadow-sm"
                >
                  {Math.max(0, countdownSeconds)}s
                </span>
              )}
            </motion.div>
          </AnimatePresence>
        </div>
        
        {/* Progress Bar */}
        <div className="w-64 h-1 bg-muted rounded-full mx-auto mt-6 overflow-hidden">
          <motion.div 
            initial={{ width: 0 }}
            animate={{ width: `${((stepIndex + 1) / STEPS.length) * 100}%` }}
            className="h-full bg-primary"
          />
        </div>

        {underdogPreview?.eligible && underdogHandle && (
          <div
            data-testid="underdog-bonus-preview"
            className="mt-6 max-w-md mx-auto rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200 flex items-center justify-center gap-2"
          >
            <Sparkles className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
            <span>
              <strong className="font-semibold text-amber-300">Underdog Bonus Active:</strong>{" "}
              @{underdogHandle} (Lv {Math.min(underdogPreview.player1Level, underdogPreview.player2Level)} vs Lv{" "}
              {Math.max(underdogPreview.player1Level, underdogPreview.player2Level)}) earns{" "}
              <strong className="font-semibold text-amber-300">×{underdogPreview.multiplier} XP</strong>{" "}
              (+{underdogPreview.potentialBonusXp} bonus XP{underdogPreview.capped ? ", capped" : ""}) on victory!
            </span>
          </div>
        )}
      </div>
    </motion.div>
  );
}
