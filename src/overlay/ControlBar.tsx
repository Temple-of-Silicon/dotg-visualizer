import { useState, useEffect } from 'react';
import type { AudioSource } from '../audio/AudioEngine';

interface ControlBarProps {
  source: AudioSource;
  onToggleSource: () => void;
  sceneName: string;
  sceneNumber: number;
  midiConnected: boolean;
}

export function ControlBar({
  source,
  onToggleSource,
  sceneName,
  sceneNumber,
  midiConnected,
}: ControlBarProps) {
  const [visible, setVisible] = useState(false);
  const [forceVisible, setForceVisible] = useState(false);

  // H key toggles
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'h' || e.key === 'H') {
        setForceVisible((v) => !v);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  const show = visible || forceVisible;

  return (
    <div
      onMouseEnter={() => setVisible(true)}
      onMouseLeave={() => setVisible(false)}
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        height: 40,
        zIndex: 20,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0 16px',
          height: 40,
          background: 'rgba(26, 26, 46, 0.85)',
          borderBottom: '1px solid rgba(74, 68, 100, 0.3)',
          fontFamily: "'Commit Mono', monospace",
          fontSize: '0.75rem',
          color: '#4a4464',
          opacity: show ? 1 : 0,
          transition: 'opacity 200ms ease',
          pointerEvents: show ? 'auto' : 'none',
        }}
      >
        <button
          onClick={onToggleSource}
          style={{
            background: 'none',
            border: '1px solid #4a4464',
            borderRadius: 4,
            color: '#C478FF',
            fontFamily: "'Commit Mono', monospace",
            fontSize: '0.7rem',
            padding: '4px 10px',
            cursor: 'pointer',
          }}
        >
          {source === 'mic' ? 'MIC' : 'SYSTEM'}
        </button>

        <span>
          {sceneNumber}: {sceneName}
        </span>

        <span
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
          }}
        >
          <span
            style={{
              width: 8,
              height: 8,
              borderRadius: '50%',
              background: midiConnected ? '#6a9a6a' : '#4a4a4a',
            }}
          />
          MIDI
        </span>
      </div>
    </div>
  );
}
