import { describe, it, expect, vi, beforeEach } from "vitest";
import { revalidateTag } from "next/cache";
import { GET } from "./route";

vi.mock("next/cache", () => ({
  revalidateTag: vi.fn(),
}));

describe("GET /api/github/developer (#7435)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.INTERNAL_API_URL;
    delete process.env.NEXT_PUBLIC_API_URL;
  });

  it("rejects malformed or path-injecting usernames with 400 before external fetches", async () => {
    const fetchSpy = vi.spyOn(global, "fetch");

    for (const bad of ["../orgs", "alice?role=admin", "-badhandle", "user&per_page=1"]) {
      const res = await GET(
        new Request(`http://localhost:3000/api/github/developer?username=${encodeURIComponent(bad)}`)
      );
      expect(res.status).toBe(400);
    }

    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it("calls Next 16 revalidateTag with expire profile on force=true and encodes upstream queries", async () => {
    const fetchSpy = vi.spyOn(global, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/users/octo-cat")) {
        return new Response(
          JSON.stringify({ id: 1, login: "octo-cat", name: "Octo", followers: 10, public_repos: 1 }),
          { status: 200 }
        );
      }
      if (url.includes("/search/")) {
        return new Response(JSON.stringify({ total_count: 3 }), { status: 200 });
      }
      if (url.includes("github-contributions-api")) {
        return new Response(JSON.stringify({ contributions: [] }), { status: 200 });
      }
      return new Response(JSON.stringify([]), { status: 200 });
    });

    try {
      const res = await GET(
        new Request("http://localhost:3000/api/github/developer?username=octo-cat&force=true")
      );
      expect(res.status).toBe(200);
      expect(revalidateTag).toHaveBeenCalledWith("github-octo-cat", { expire: 0 });
      expect(fetchSpy).toHaveBeenCalledWith(
        "https://api.github.com/users/octo-cat",
        expect.any(Object)
      );
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it("logs and surfaces partial warnings when secondary upstream fetches fail", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetchSpy = vi.spyOn(global, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/users/octo-cat")) {
        return new Response(
          JSON.stringify({ id: 1, login: "octo-cat", followers: 5, public_repos: 2 }),
          { status: 200 }
        );
      }
      throw new Error("Upstream rate limit");
    });

    try {
      const res = await GET(
        new Request("http://localhost:3000/api/github/developer?username=octo-cat")
      );
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.warnings).toEqual(
        expect.arrayContaining(["repos", "prs", "reviews", "issues", "commits", "events"])
      );
      expect(warnSpy).toHaveBeenCalled();
    } finally {
      fetchSpy.mockRestore();
      warnSpy.mockRestore();
    }
  });
});
