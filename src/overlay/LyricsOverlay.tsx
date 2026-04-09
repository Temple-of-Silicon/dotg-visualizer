import { useState, useEffect, useCallback } from 'react';
import type { Lyric } from '../scenes/types';

interface LyricsOverlayProps {
  lyrics: Lyric[];
}

export function LyricsOverlay({ lyrics }: LyricsOverlayProps) {
  const [index, setIndex] = useState(0);
  const [visible, setVisible] = useState(true);

  // Auto-cycle lyrics
  useEffect(() => {
    if (lyrics.length === 0) return;
    setIndex(0);
    setVisible(true);
  }, [lyrics]);

  useEffect(() => {
    if (lyrics.length === 0) return;
    const lyric = lyrics[index % lyrics.length]!;

    // Fade in, hold, fade out, advance
    setVisible(true);
    const holdTimer = setTimeout(() => {
      setVisible(false);
    }, lyric.durationMs);

    const advanceTimer = setTimeout(() => {
      setIndex((i) => (i + 1) % lyrics.length);
    }, lyric.durationMs + 600); // 300ms fade out + 300ms pause

    return () => {
      clearTimeout(holdTimer);
      clearTimeout(advanceTimer);
    };
  }, [index, lyrics]);

  // Arrow key navigation
  const navigate = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') setIndex((i) => (i + 1) % lyrics.length);
      if (e.key === 'ArrowLeft') setIndex((i) => (i - 1 + lyrics.length) % lyrics.length);
    },
    [lyrics.length],
  );

  useEffect(() => {
    window.addEventListener('keydown', navigate);
    return () => window.removeEventListener('keydown', navigate);
  }, [navigate]);

  if (lyrics.length === 0) return null;

  const lyric = lyrics[index % lyrics.length]!;

  return (
    <div
      style={{
        position: 'fixed',
        bottom: '15%',
        left: 0,
        right: 0,
        textAlign: 'center',
        pointerEvents: 'none',
        zIndex: 10,
        opacity: visible ? 1 : 0,
        transition: 'opacity 300ms ease',
      }}
    >
      <span
        style={{
          fontFamily: "'Fraunces', serif",
          fontVariationSettings: "'WONK' 1, 'SOFT' 100",
          fontWeight: 300,
          fontSize: 'clamp(2rem, 5vw, 4rem)',
          color: '#e0d8f0',
          textShadow:
            '0 0 20px rgba(196, 120, 255, 0.6), ' +
            '0 0 60px rgba(120, 182, 255, 0.3), ' +
            '0 0 120px rgba(255, 120, 225, 0.15), ' +
            '0 2px 4px rgba(0, 0, 0, 0.8)',
          letterSpacing: '0.08em',
        }}
      >
        {lyric.text}
      </span>
    </div>
  );
}
