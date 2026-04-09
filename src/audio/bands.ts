export interface Bands {
  sub: number;      // 20-60Hz
  bass: number;     // 60-250Hz
  mid: number;      // 250-2000Hz
  high: number;     // 2000-8000Hz
  presence: number; // 8000-16000Hz
  energy: number;   // overall RMS
}

const BAND_RANGES: [keyof Omit<Bands, 'energy'>, number, number][] = [
  ['sub', 20, 60],
  ['bass', 60, 250],
  ['mid', 250, 2000],
  ['high', 2000, 8000],
  ['presence', 8000, 16000],
];

/**
 * Extract frequency bands from FFT data.
 * @param frequencyData - Uint8Array from AnalyserNode.getByteFrequencyData()
 * @param sampleRate - AudioContext sample rate (typically 44100 or 48000)
 * @param fftSize - AnalyserNode fftSize (2048)
 */
export function extractBands(
  frequencyData: Uint8Array,
  sampleRate: number,
  fftSize: number,
): Bands {
  const binCount = frequencyData.length;
  const binFreq = sampleRate / fftSize; // Hz per bin

  const bands = {} as Bands;
  let totalEnergy = 0;

  for (const [name, lo, hi] of BAND_RANGES) {
    const loIdx = Math.max(0, Math.floor(lo / binFreq));
    const hiIdx = Math.min(binCount - 1, Math.floor(hi / binFreq));

    let sum = 0;
    let count = 0;
    for (let i = loIdx; i <= hiIdx; i++) {
      sum += frequencyData[i]!;
      count++;
    }
    // Normalize to 0-1
    bands[name] = count > 0 ? sum / (count * 255) : 0;
  }

  // RMS energy across all bins
  for (let i = 0; i < binCount; i++) {
    const v = frequencyData[i]! / 255;
    totalEnergy += v * v;
  }
  bands.energy = Math.sqrt(totalEnergy / binCount);

  return bands;
}

/**
 * Smooth bands using exponential moving average.
 * Mutates `smoothed` in place and returns it.
 */
export function smoothBands(
  smoothed: Bands,
  raw: Bands,
  factor: number = 0.15,
): Bands {
  const keys = Object.keys(smoothed) as (keyof Bands)[];
  for (const k of keys) {
    smoothed[k] += (raw[k] - smoothed[k]) * factor;
  }
  return smoothed;
}

export function zeroBands(): Bands {
  return { sub: 0, bass: 0, mid: 0, high: 0, presence: 0, energy: 0 };
}
