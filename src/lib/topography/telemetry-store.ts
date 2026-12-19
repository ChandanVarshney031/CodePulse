import type { LiveTelemetryPayload, TopographyGraph } from "@/types/topography";

// In-memory live developer cursor & test-failure state (can be synced via Socket.IO or CI webhook)
const liveTelemetry: Required<LiveTelemetryPayload> = {
  cursors: {},
  failedModules: [],
};

export const TOPOGRAPHY_GRAPH_CACHE_TTL_MS = 5 * 60 * 1000;
const graphCache = new Map<
  string,
  { graph: TopographyGraph; expiresAt: number }
>();

export function getCachedTopographyGraph(
  targetDir: string,
  now = Date.now(),
): TopographyGraph | null {
  const cached = graphCache.get(targetDir);
  if (cached && cached.expiresAt > now) {
    return cached.graph;
  }
  return null;
}

export function setCachedTopographyGraph(
  targetDir: string,
  graph: TopographyGraph,
  now = Date.now(),
): void {
  graphCache.set(targetDir, {
    graph,
    expiresAt: now + TOPOGRAPHY_GRAPH_CACHE_TTL_MS,
  });
}

export function clearTopographyCache(): void {
  graphCache.clear();
}

export function getLiveTelemetry(): Required<LiveTelemetryPayload> {
  return {
    cursors: { ...liveTelemetry.cursors },
    failedModules: [...liveTelemetry.failedModules],
  };
}

export function updateLiveTelemetry(
  body: LiveTelemetryPayload,
): Required<LiveTelemetryPayload> {
  if (body.cursors && typeof body.cursors === "object") {
    liveTelemetry.cursors = { ...liveTelemetry.cursors, ...body.cursors };
  }
  if (Array.isArray(body.failedModules)) {
    liveTelemetry.failedModules = body.failedModules;
  }
  return getLiveTelemetry();
}
