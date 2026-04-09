export interface Lyric {
  text: string;
  durationMs: number;
}

export interface Scene {
  name: string;
  shader: string;
  palette: [string, string, string];
  lyrics: Lyric[];
  uniforms?: Record<string, number>;
}
