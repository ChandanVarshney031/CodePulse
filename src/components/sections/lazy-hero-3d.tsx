"use client";

import dynamic from "next/dynamic";
import React from "react";
import { HeroStaticVisual } from "./hero-static-visual";

export function Hero3DSkeleton() {
  return <HeroStaticVisual />;
}

export const LazyHero3D = dynamic(
  () => import("./hero-3d").then((mod) => mod.Hero3D),
  {
    ssr: true,
    loading: () => <Hero3DSkeleton />,
  },
);

export default LazyHero3D;
