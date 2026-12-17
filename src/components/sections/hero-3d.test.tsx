import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import fs from "node:fs";
import path from "node:path";
import { Hero3D, shouldEnableInteractiveHero } from "./hero-3d";

const reducedMotion = vi.hoisted(() => ({ value: false }));
const isDesktop = vi.hoisted(() => ({ value: true }));

vi.mock("motion/react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("motion/react")>();
  return { ...actual, useReducedMotion: () => reducedMotion.value };
});

function installMatchMedia() {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: vi.fn((query: string) => ({
      matches:
        query === "(prefers-reduced-motion: reduce)"
          ? reducedMotion.value
          : query === "(min-width: 1024px)"
          ? isDesktop.value
          : false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

describe("Hero3D Lazy Loading, Mobile & Reduced-Motion Fallback (#92 & #7826)", () => {
  beforeEach(() => {
    reducedMotion.value = false;
    isDesktop.value = true;
    installMatchMedia();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("keeps heavy 3D/animation imports out of the initial hero-3d.tsx entry module", () => {
    const heroSource = fs.readFileSync(
      path.resolve(__dirname, "hero-3d.tsx"),
      "utf8",
    );
    expect(heroSource).not.toMatch(/from\s+["']three["']/);
    expect(heroSource).not.toMatch(/from\s+["']@react-three/);
    expect(heroSource).not.toMatch(/from\s+["']gsap["']/);
    expect(heroSource).not.toMatch(/from\s+["']motion\/react["']/);
    expect(heroSource).toContain('import("./hero-3d-scene")');
  });

  it("renders static hero on first paint and dynamically loads 3D scene after paint on desktop", async () => {
    const { container } = render(<Hero3D />);

    // Headline and static hero image are immediately available on first paint
    expect(screen.getByText("Your GitHub,")).toBeInTheDocument();
    expect(screen.getByText("Gamified")).toBeInTheDocument();
    expect(screen.getByTestId("hero-static-visual")).toBeInTheDocument();
    expect(
      container.querySelector('img[src="/images/hero-analytics-static.svg"]'),
    ).not.toBeNull();

    // CSS module retains reduced-motion guards
    expect(container.querySelector("style")).toBeNull();
    const cssContent = fs.readFileSync(
      path.resolve(__dirname, "hero-3d.module.css"),
      "utf8",
    );
    expect(cssContent).toContain("@media (prefers-reduced-motion: no-preference)");
    expect(cssContent).toContain("@media (prefers-reduced-motion: reduce)");

    // After first paint (rAF + dynamic import), interactive 3D scene mounts on desktop
    await waitFor(() => {
      expect(screen.getByTestId("hero-3d-scene")).toBeInTheDocument();
    });

    const rightContainer = container.querySelector('[style*="perspective: 1200px"]');
    expect(rightContainer).not.toBeNull();

    const dashboard = container.querySelector(".hero-dashboard");
    expect(dashboard).toHaveStyle("transform-style: preserve-3d");

    const particles = container.querySelectorAll(".hero-particle");
    expect(particles.length).toBeGreaterThan(0);
  });

  it("shows static hero and skips loading 3D scene when prefers-reduced-motion is set", async () => {
    reducedMotion.value = true;
    installMatchMedia();

    const { container } = render(<Hero3D />);

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
    });

    expect(screen.getByText("Your GitHub,")).toBeInTheDocument();
    expect(screen.getByText("Gamified")).toBeInTheDocument();
    expect(screen.getByText("CodePulse Analytics")).toBeInTheDocument();

    expect(screen.getByTestId("hero-static-visual")).toBeInTheDocument();
    expect(screen.queryByTestId("hero-3d-scene")).toBeNull();

    const rightContainer = container.querySelector('[style*="perspective: none"]');
    expect(rightContainer).not.toBeNull();

    const dashboard = container.querySelector(".hero-dashboard");
    expect(dashboard).toHaveStyle("transform-style: flat");

    expect(container.querySelectorAll(".hero-particle").length).toBe(0);
  });

  it("skips 3D scene on small screens (<1024px) and shows lightweight static image", async () => {
    isDesktop.value = false;
    installMatchMedia();

    render(<Hero3D />);

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
    });

    expect(shouldEnableInteractiveHero()).toBe(false);
    expect(screen.getByTestId("hero-static-visual")).toBeInTheDocument();
    expect(screen.queryByTestId("hero-3d-scene")).toBeNull();
  });

  it("skips 3D scene on Save-Data or low-core devices", () => {
    vi.stubGlobal("navigator", {
      hardwareConcurrency: 2,
      connection: { saveData: false },
    });
    expect(shouldEnableInteractiveHero()).toBe(false);

    vi.stubGlobal("navigator", {
      hardwareConcurrency: 8,
      connection: { saveData: true },
    });
    expect(shouldEnableInteractiveHero()).toBe(false);
  });
});
