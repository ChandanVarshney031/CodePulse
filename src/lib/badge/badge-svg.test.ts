import { describe, it, expect } from "vitest";
import { generateBadgeSvg, generateFallbackSvg } from "./badge-svg";

describe("badge-svg accessibility", () => {
  it("includes role=img, aria-labelledby, title, and desc with escaped values", () => {
    const svg = generateBadgeSvg({
      username: `octo<cat>`,
      name: `Octo & "Cat"`,
      score: 88,
      rankTitle: "Top 1% Worldwide",
      personaTitle: "Open Source Hero",
      tier: "DIAMOND",
      totalCommits: 1200,
      totalStars: 340,
      totalPRs: 95,
      streak: 14,
    });

    expect(svg).toContain('role="img"');
    expect(svg).toContain('aria-labelledby="badge-title badge-desc"');
    expect(svg).toContain('<title id="badge-title">');
    expect(svg).toContain("Score 88/100");
    expect(svg).toContain('<desc id="badge-desc">');
    expect(svg).toContain("octo&lt;cat&gt;");
    expect(svg).toContain("Octo &amp; &quot;Cat&quot;");
  });

  it("includes accessible title and desc on fallback SVG with escaped username", () => {
    const svg = generateFallbackSvg(`<bad>`);
    expect(svg).toContain('role="img"');
    expect(svg).toContain('aria-labelledby="fallback-badge-title fallback-badge-desc"');
    expect(svg).toContain('<title id="fallback-badge-title">');
    expect(svg).toContain('<desc id="fallback-badge-desc">');
    expect(svg).toContain("&lt;bad&gt;");
  });
});
