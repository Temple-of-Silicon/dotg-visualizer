import { useRef, useEffect } from 'react';
import qrcode from 'qrcode-generator';

const SKILLSTONE_URL = 'https://temple.manzanita.dev/tuavah';

interface QrCornerProps {
  subLevel: number; // 0-1, for breathing animation
}

export function QrCorner({ subLevel }: QrCornerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const qr = qrcode(0, 'L');
    qr.addData(SKILLSTONE_URL);
    qr.make();

    const ctx = canvas.getContext('2d')!;
    const modules = qr.getModuleCount();
    const cellSize = 80 / modules;

    canvas.width = 80;
    canvas.height = 80;
    ctx.fillStyle = 'transparent';
    ctx.clearRect(0, 0, 80, 80);

    for (let row = 0; row < modules; row++) {
      for (let col = 0; col < modules; col++) {
        if (qr.isDark(row, col)) {
          ctx.fillStyle = 'rgba(224, 216, 204, 0.9)';
          ctx.fillRect(col * cellSize, row * cellSize, cellSize, cellSize);
        }
      }
    }
  }, []);

  const opacity = 0.6 + subLevel * 0.4;

  return (
    <canvas
      ref={canvasRef}
      width={80}
      height={80}
      style={{
        position: 'fixed',
        bottom: 20,
        right: 20,
        width: 80,
        height: 80,
        opacity,
        transition: 'opacity 100ms ease',
        zIndex: 10,
        pointerEvents: 'none',
      }}
    />
  );
}
