"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ArrowRight,
  ChevronRight,
  Play,
  Sparkles,
} from "lucide-react";
import { GithubIcon } from "@/components/icons/github";
import { HeroStaticVisual } from "./hero-static-visual";
import styles from "./hero-3d.module.css";

const DESKTOP_MEDIA_QUERY = "(min-width: 1024px)";
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

const DynamicHero3DScene = dynamic(
  () => import("./hero-3d-scene").then((mod) => mod.Hero3DScene),
  {
    ssr: false,
    loading: () => <HeroStaticVisual />,
  },
);

const DynamicHero3DParticles = dynamic(
  () => import("./hero-3d-scene").then((mod) => mod.Hero3DParticles),
  {
    ssr: false,
  },
);

/**
 * Evaluates whether the interactive 3D hero should be loaded for the current device/session.
 * Skips 3D loading on small screens (< 1024px), when prefers-reduced-motion is set,
 * when Save-Data is enabled, or on low-core devices.
 */
export function shouldEnableInteractiveHero(): boolean {
  if (typeof window === "undefined") {
    return false;
  }

  if (typeof window.matchMedia === "function") {
    if (window.matchMedia(REDUCED_MOTION_QUERY).matches) {
      return false;
    }
    const desktopQuery = window.matchMedia(DESKTOP_MEDIA_QUERY);
    if (!desktopQuery.matches) {
      return false;
    }
  } else if (window.innerWidth < 1024) {
    return false;
  }

  const nav = typeof navigator !== "undefined" ? navigator : undefined;
  const connection = (nav as { connection?: { saveData?: boolean } } | undefined)
    ?.connection;
  if (connection?.saveData) {
    return false;
  }

  if (
    typeof nav?.hardwareConcurrency === "number" &&
    nav.hardwareConcurrency > 0 &&
    nav.hardwareConcurrency <= 2
  ) {
    return false;
  }

  return true;
}

export function Hero3D() {
  const [enableInteractive3D, setEnableInteractive3D] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let rafId: number | null = null;
    let idleId: number | null = null;
    let fallbackTimer: ReturnType<typeof setTimeout> | null = null;

    const evaluateAndSchedule = () => {
      if (!shouldEnableInteractiveHero()) {
        setEnableInteractive3D(false);
        return;
      }

      const activate = () => {
        if (!cancelled && shouldEnableInteractiveHero()) {
          setEnableInteractive3D(true);
        }
      };

      // Defer dynamic 3D bundle load until after first paint
      if (typeof window.requestAnimationFrame === "function") {
        rafId = window.requestAnimationFrame(() => {
          const win = window as Window & {
            requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
          };
          if (typeof win.requestIdleCallback === "function") {
            idleId = win.requestIdleCallback(activate, { timeout: 1500 });
          } else {
            fallbackTimer = setTimeout(activate, 0);
          }
        });
      } else {
        fallbackTimer = setTimeout(activate, 0);
      }
    };

    evaluateAndSchedule();

    const reducedMotionMq =
      typeof window.matchMedia === "function"
        ? window.matchMedia(REDUCED_MOTION_QUERY)
        : null;
    const desktopMq =
      typeof window.matchMedia === "function"
        ? window.matchMedia(DESKTOP_MEDIA_QUERY)
        : null;

    const handlePreferenceChange = () => {
      if (!shouldEnableInteractiveHero()) {
        setEnableInteractive3D(false);
      } else {
        evaluateAndSchedule();
      }
    };

    reducedMotionMq?.addEventListener?.("change", handlePreferenceChange);
    desktopMq?.addEventListener?.("change", handlePreferenceChange);

    return () => {
      cancelled = true;
      if (rafId !== null && typeof window.cancelAnimationFrame === "function") {
        window.cancelAnimationFrame(rafId);
      }
      const win = window as Window & { cancelIdleCallback?: (id: number) => void };
      if (idleId !== null && typeof win.cancelIdleCallback === "function") {
        win.cancelIdleCallback(idleId);
      }
      if (fallbackTimer !== null) {
        clearTimeout(fallbackTimer);
      }
      reducedMotionMq?.removeEventListener?.("change", handlePreferenceChange);
      desktopMq?.removeEventListener?.("change", handlePreferenceChange);
    };
  }, []);

  return (
    <section
      aria-label="Hero Overview"
      className={`${styles.heroRoot} relative min-h-screen flex items-center pt-16 overflow-hidden`}
    >
      {/* Background glow effects */}
      <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
        <div
          className="absolute top-1/4 right-1/3 w-[500px] h-[500px] rounded-full blur-[180px] hero-glow"
          style={{ background: "rgba(56, 189, 248, 0.08)" }}
        />
        <div
          className="absolute bottom-1/3 left-1/4 w-[400px] h-[400px] rounded-full blur-[160px] hero-glow"
          style={{
            background: "rgba(14, 165, 233, 0.06)",
            animationDelay: "2s",
          }}
        />
        <div
          className="absolute top-2/3 right-1/4 w-[300px] h-[300px] rounded-full blur-[120px] hero-glow"
          style={{
            background: "rgba(56, 189, 248, 0.05)",
            animationDelay: "3s",
          }}
        />
      </div>

      {/* Grid overlay */}
      <div
        aria-hidden="true"
        className="absolute inset-0 opacity-[0.04]"
        style={{
          backgroundImage: `linear-gradient(rgba(56,189,248,0.3) 1px, transparent 1px), linear-gradient(90deg, rgba(56,189,248,0.3) 1px, transparent 1px)`,
          backgroundSize: "60px 60px",
        }}
      />

      {/* Floating Particles (dynamically loaded only when interactive 3D is active) */}
      {enableInteractive3D ? <DynamicHero3DParticles /> : null}

      {/* Content */}
      <div className="relative z-10 max-w-7xl mx-auto px-6 w-full grid lg:grid-cols-2 gap-8 lg:gap-16 items-center">
        {/* Left - Text Content (always immediate, zero 3D JS dependency) */}
        <div className="order-2 lg:order-1">
          {/* Badge */}
          <div
            className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full text-sm mb-8"
            style={{
              background: "rgba(56, 189, 248, 0.08)",
              border: "1px solid rgba(56, 189, 248, 0.2)",
              color: "rgba(56, 189, 248, 0.9)",
            }}
          >
            <Sparkles className="w-4 h-4" aria-hidden="true" />
            <span>Now tracking 250,000+ developers worldwide</span>
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </div>

          {/* Headline */}
          <h1 className="text-5xl sm:text-6xl lg:text-7xl font-bold leading-[0.95] tracking-tight mb-6">
            Your GitHub,{" "}
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-sky-400 to-blue-500">
              Gamified
            </span>
          </h1>

          {/* Subtitle */}
          <p className="text-lg text-slate-400 max-w-lg mb-10">
            Track your coding journey with beautiful analytics. Compete with
            developers worldwide. Earn achievements and climb the leaderboard.
          </p>

          {/* CTA Buttons */}
          <div className="flex flex-col sm:flex-row items-start gap-4">
            <Link
              href="/dashboard"
              aria-label="Start with GitHub - Track and gamify your coding journey"
              className="rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#020617]"
            >
              <div
                className="flex items-center gap-2 px-8 py-4 rounded-2xl text-white font-semibold text-lg transition-transform hover:scale-[1.03] active:scale-[0.97]"
                style={{
                  background: "linear-gradient(135deg, #0ea5e9, #3b82f6)",
                  boxShadow: "0 8px 32px rgba(14, 165, 233, 0.3)",
                }}
              >
                <GithubIcon className="w-5 h-5" aria-hidden="true" />
                Start with GitHub
                <ArrowRight className="w-5 h-5" aria-hidden="true" />
              </div>
            </Link>
            <Link
              href="/dashboard"
              aria-label="View interactive demo of developer analytics"
              className="rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#020617]"
            >
              <div
                className="flex items-center gap-2 px-8 py-4 rounded-2xl font-semibold text-lg transition-all text-slate-200 hover:text-white hover:scale-[1.03] active:scale-[0.97]"
                style={{
                  background: "rgba(56, 189, 248, 0.08)",
                  border: "1px solid rgba(56, 189, 248, 0.2)",
                }}
              >
                <Play className="w-5 h-5" aria-hidden="true" />
                View Demo
              </div>
            </Link>
          </div>
        </div>

        {/* Right - Static lightweight image initially / on mobile / reduced-motion; dynamic 3D scene after first paint on desktop */}
        {enableInteractive3D ? <DynamicHero3DScene /> : <HeroStaticVisual />}
      </div>
    </section>
  );
}
