import { describe, it, expect } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { SpatialAudioRoom } from "./spatial-audio-room";

describe("SpatialAudioRoom", () => {
  it("renders participant avatars using next/image via DeveloperAvatar without raw img elements missing sizes", () => {
    render(
      <SpatialAudioRoom
        roomId="room-test"
        initialParticipants={[
          {
            id: "u1",
            name: "Alice",
            avatar: "https://github.com/alice.png",
            x: 10,
            y: -10,
            isSpeaking: true,
            volume: 85,
          },
        ]}
      />,
    );

    const img = screen.getByRole("img", { name: "Alice" });
    expect(img).toHaveAttribute("sizes", "40px");
  });

  it("exposes Stereo Pan controls when selecting a participant", () => {
    render(
      <SpatialAudioRoom
        roomId="room-test"
        initialParticipants={[
          {
            id: "u1",
            name: "Alice",
            avatar: "https://github.com/alice.png",
            x: 10,
            y: -10,
            isSpeaking: true,
            volume: 85,
          },
        ]}
      />,
    );

    fireEvent.click(screen.getByText("Alice"));
    expect(screen.getByText("Stereo Pan: R +10")).toBeInTheDocument();
    expect(screen.getByText("Pan")).toBeInTheDocument();
  });
});
