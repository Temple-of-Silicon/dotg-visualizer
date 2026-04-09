export interface Lyric {
  text: string;
  durationMs: number;
}

export interface Scene {
  name: string;
  palette: [string, string, string];
  lyrics: Lyric[];
}
