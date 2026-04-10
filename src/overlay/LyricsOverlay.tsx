import { useEffect, type RefObject } from "react";
import type { Lyric } from "../scenes/types";
import type { TerrainScene } from "../engine/TerrainScene";

interface LyricsOverlayProps {
  lyrics: Lyric[];
  terrainRef: RefObject<TerrainScene | null>;
}

export function LyricsOverlay({ lyrics, terrainRef }: LyricsOverlayProps) {
  // Concatenate all lyrics into one string and render as a spiral
  useEffect(() => {
    if (lyrics.length === 0) return;
    const t = terrainRef.current;
    if (!t) return;

    const allText = lyrics.map((l) => l.text).join(" · ");
    t.setLyric(allText, true);

    return () => {
      t.setLyric("", false);
    };
  }, [lyrics, terrainRef]);

  return null;
}
