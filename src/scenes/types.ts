export interface Lyric {
  text: string;
  durationMs: number;
}

/** IQ cosine palette: color(t) = a + b * cos(2π(c·t + d)) */
export type CosinePalette = {
  a: [number, number, number];  // bias (center)
  b: [number, number, number];  // amplitude (contrast)
  c: [number, number, number];  // frequency (cycles)
  d: [number, number, number];  // phase (hue shift)
};

export interface Scene {
  name: string;
  palette: CosinePalette;
  lyrics: Lyric[];
}
