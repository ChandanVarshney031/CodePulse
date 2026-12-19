import { describe, it, expect, vi, beforeEach } from "vitest";
import path from "node:path";
import { NextRequest } from "next/server";
import { clearTopographyCache } from "@/lib/topography/telemetry-store";
import { GET } from "./route";

const mockBuildTopographyGraph = vi.fn();

vi.mock("@/lib/topography/analyser", () => ({
  buildTopographyGraph: (...args: unknown[]) => mockBuildTopographyGraph(...args),
}));

describe("GET /api/topography path traversal protection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearTopographyCache();
    mockBuildTopographyGraph.mockResolvedValue({
      nodes: [],
      edges: [],
      stats: { totalModules: 0, totalEdges: 0, avgComplexity: 0 },
    });
  });

  it("rejects parent directory traversal and absolute external paths with 400", async () => {
    const req1 = new NextRequest("http://localhost:3000/api/topography?repoPath=../../etc");
    const res1 = await GET(req1);
    expect(res1.status).toBe(400);
    expect(mockBuildTopographyGraph).not.toHaveBeenCalled();

    const externalPath = process.platform === "win32" ? "C:\\Windows\\System32" : "/etc";
    const req2 = new NextRequest(
      `http://localhost:3000/api/topography?repoPath=${encodeURIComponent(externalPath)}`
    );
    const res2 = await GET(req2);
    expect(res2.status).toBe(400);
    expect(mockBuildTopographyGraph).not.toHaveBeenCalled();
  });

  it("allows workspace root and validated subdirectories inside workspace", async () => {
    const reqDefault = new NextRequest("http://localhost:3000/api/topography");
    const resDefault = await GET(reqDefault);
    expect(resDefault.status).toBe(200);
    expect(mockBuildTopographyGraph).toHaveBeenCalledTimes(1);

    const reqSubdir = new NextRequest("http://localhost:3000/api/topography?repoPath=src");
    const resSubdir = await GET(reqSubdir);
    expect(resSubdir.status).toBe(200);
    expect(mockBuildTopographyGraph).toHaveBeenLastCalledWith(
      expect.stringContaining(`${path.sep}src`),
      expect.any(Object)
    );
  });

  it("caches static AST graph across repeated GET calls within TTL", async () => {
    const req1 = new NextRequest("http://localhost:3000/api/topography");
    const res1 = await GET(req1);
    expect(res1.status).toBe(200);

    const req2 = new NextRequest("http://localhost:3000/api/topography");
    const res2 = await GET(req2);
    expect(res2.status).toBe(200);
    expect(mockBuildTopographyGraph).toHaveBeenCalledTimes(1);
  });
});
