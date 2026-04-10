import { useState, useEffect, useCallback, type RefObject } from "react";
import type { Lyric } from "../scenes/types";
import type { TerrainScene } from "../engine/TerrainScene";

interface LyricsOverlayProps {
  lyrics: Lyric[];
  terrainRef: RefObject<TerrainScene | null>;
}

export function LyricsOverlay({ lyrics, terrainRef }: LyricsOverlayProps) {
  const [index, setIndex] = useState(0);

  // Reset on lyrics change
  useEffect(() => {
    if (lyrics.length === 0) return;
    setIndex(0);
  }, [lyrics]);

  // Cycle lyrics — push text into the 3D scene
  useEffect(() => {
    if (lyrics.length === 0) return;
    const lyric = lyrics[index % lyrics.length]!;
    const t = terrainRef.current;

    // Show
    t?.setLyric(lyric.text, true);

    // Fade out after hold
    const holdTimer = setTimeout(() => {
      t?.setLyric(lyric.text, false);
    }, lyric.durationMs);

    // Advance to next
    const advanceTimer = setTimeout(
      () => {
        setIndex((i) => (i + 1) % lyrics.length);
      },
      lyric.durationMs + 600,
    );

    return () => {
      clearTimeout(holdTimer);
      clearTimeout(advanceTimer);
    };
  }, [index, lyrics, terrainRef]);

  // Arrow key navigation
  const navigate = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") setIndex((i) => (i + 1) % lyrics.length);
      if (e.key === "ArrowLeft")
        setIndex((i) => (i - 1 + lyrics.length) % lyrics.length);
    },
    [lyrics.length],
  );

  useEffect(() => {
    window.addEventListener("keydown", navigate);
    return () => window.removeEventListener("keydown", navigate);
  }, [navigate]);

  // No DOM output — lyrics render inside the 3D scene
  return null;
}
