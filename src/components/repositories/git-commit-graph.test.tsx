import React from "react";
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { GitCommitGraph, type CommitNode } from "./git-commit-graph";

describe("GitCommitGraph", () => {
  it("renders a clean empty state instead of hardcoded mock commits when initialCommits is omitted", () => {
    render(<GitCommitGraph repoId="test-repo" />);

    expect(screen.getByText("No commits to display")).toBeInTheDocument();
    expect(screen.queryByText(/Babin123456/i)).not.toBeInTheDocument();
  });

  it("syncs rendered commits when initialCommits prop updates", () => {
    const firstBatch: CommitNode[] = [
      {
        hash: "1111111111111111111111111111111111111111",
        shortHash: "1111111",
        message: "feat: initial commit",
        author: "alice",
        date: "2026-12-01",
        branch: "main",
        verified: true,
        signatureType: "GPG",
        parents: [],
      },
    ];
    const secondBatch: CommitNode[] = [
      {
        hash: "2222222222222222222222222222222222222222",
        shortHash: "2222222",
        message: "fix: updated commit",
        author: "bob",
        date: "2026-12-02",
        branch: "main",
        verified: false,
        parents: ["1111111"],
      },
    ];

    const { rerender } = render(<GitCommitGraph repoId="test-repo" initialCommits={firstBatch} />);
    expect(screen.getByText("feat: initial commit")).toBeInTheDocument();

    rerender(<GitCommitGraph repoId="test-repo" initialCommits={secondBatch} />);
    expect(screen.getByText("fix: updated commit")).toBeInTheDocument();
    expect(screen.queryByText("feat: initial commit")).not.toBeInTheDocument();
  });
});
