import type { CosinePalette, Scene } from './types';

// ── Cosine palettes: color(t) = a + b·cos(2π(c·t + d)) ──
// t=0 is valleys (dark), t=1 is peaks (bright)
// Each scene uses the DotG brand triad: violet, pink, aqua

const palInvocation: CosinePalette = {
  // violet → aqua sweep (IQ style: full range, phase-shifted)
  a: [0.5, 0.5, 0.5],
  b: [0.5, 0.5, 0.5],
  c: [1.0, 0.7, 0.4],
  d: [0.80, 0.90, 0.30],
};

const palEmergence: CosinePalette = {
  // aqua → violet (cool emergence)
  a: [0.5, 0.5, 0.5],
  b: [0.5, 0.5, 0.5],
  c: [1.0, 1.0, 1.0],
  d: [0.00, 0.10, 0.20],
};

const palAccumulation: CosinePalette = {
  // pink → violet (hot, building)
  a: [0.5, 0.5, 0.5],
  b: [0.5, 0.5, 0.5],
  c: [1.0, 1.0, 1.0],
  d: [0.30, 0.20, 0.20],
};

const palTheophany: CosinePalette = {
  // all 3 brand colors — maximum spectral sweep
  a: [0.5, 0.5, 0.5],
  b: [0.5, 0.5, 0.5],
  c: [1.0, 1.0, 1.0],
  d: [0.00, 0.33, 0.67],
};

const palIntegration: CosinePalette = {
  // violet → pink (soft, resolved)
  a: [0.8, 0.5, 0.4],
  b: [0.2, 0.4, 0.2],
  c: [2.0, 1.0, 1.0],
  d: [0.00, 0.25, 0.25],
};

const palSilence: CosinePalette = {
  // muted aqua → slate (cooling, sparse)
  a: [0.5, 0.5, 0.5],
  b: [0.5, 0.5, 0.5],
  c: [2.0, 1.0, 0.0],
  d: [0.50, 0.20, 0.25],
};

// Track 1: "She Who Remembers the Void" — Invocation, drone
export const sheWhoRemembersScene: Scene = {
  name: 'She Who Remembers the Void',
  palette: palInvocation,
  lyrics: [
    { text: 'bya klebo vru-ngi', durationMs: 4000 },
    { text: 'bya klebo dai-sy', durationMs: 3500 },
    { text: 'a nie-yi... nie-yi...', durationMs: 4000 },
    { text: 'adra telo... adra vra-klo', durationMs: 4500 },
    { text: 'gro klebo sada-ku adra', durationMs: 4000 },
    { text: 'zuhe kree-ee', durationMs: 3500 },
    { text: "zligla 'ura-ku-uu", durationMs: 4000 },
    { text: 'a vlohlu ugra prelu-yi', durationMs: 4000 },
    { text: 'ngye-he-dyi', durationMs: 3000 },
    { text: 'adra cheki — adra ugra', durationMs: 3500 },
    { text: "'ye blubyo-uu", durationMs: 3000 },
    { text: "blubyo 'ye-ee", durationMs: 3000 },
    { text: 'vlakya epa-aa', durationMs: 3500 },
    { text: "bya 'ura shyo-ku", durationMs: 4000 },
    { text: 'a dage-ee', durationMs: 3500 },
    { text: 'we came here to remember', durationMs: 5000 },
  ],
};

// Track 2: "First Breath" — Emergence, 70-80 BPM
export const firstBreathScene: Scene = {
  name: 'First Breath',

  palette: palEmergence,
  lyrics: [
    { text: 'klebo shla-ku adra prelu-zi', durationMs: 4000 },
    { text: 'bya simu-uu', durationMs: 3500 },
    { text: 'gro simu nilo-ku', durationMs: 3500 },
    { text: 'a shyo gyae-yi', durationMs: 3000 },
    { text: 'a gro zligla-ku byibla-va-yi', durationMs: 4000 },
    { text: 'breathe — and the dark becomes a door', durationMs: 5000 },
    { text: 'she is the wave', durationMs: 4000 },
    { text: 'a telo-ku... a vraklo-ku...', durationMs: 4000 },
    { text: "a vra lipro dai-yi", durationMs: 3500 },
    { text: "a 'ye itra dai-yi", durationMs: 3500 },
    { text: 'a zligla iezye-yi', durationMs: 3500 },
    { text: 'breathe — and the dark becomes a door', durationMs: 5000 },
    { text: 'she is the wave', durationMs: 4000 },
    { text: 'a dage ngye-he-yi-ii', durationMs: 4000 },
    { text: 'vlakya simu-uu', durationMs: 4000 },
    { text: 'bya simu-uu...', durationMs: 4500 },
  ],
};

// Track 3: "The Accumulation" — 100-120 BPM, building
export const accumulationScene: Scene = {
  name: 'The Accumulation',

  palette: palAccumulation,
  lyrics: [
    { text: "a cheki 'ye gyae-yi", durationMs: 3000 },
    { text: "a kisru 'ye sloka-yi", durationMs: 3000 },
    { text: 'gro telo nilo — gro telo nilo', durationMs: 3500 },
    { text: 'a adra ngaso-yi', durationMs: 3000 },
    { text: 'che kisru sloka-ee', durationMs: 3000 },
    { text: 'che vlohlu ngye-he-ee', durationMs: 3000 },
    { text: 'i am the one', durationMs: 4000 },
    { text: 'the sword and the wound', durationMs: 3500 },
    { text: 'light and the dark', durationMs: 3500 },
    { text: 'A DAGE — A DAGE NGYE-HE-YI', durationMs: 3500 },
    { text: 'che drua-re-va-e... drua-re-va-e...', durationMs: 4000 },
    { text: "'ye blubyo — blubyo 'ye-ee", durationMs: 3500 },
    { text: 'she is the wave', durationMs: 4000 },
    { text: 'THE SWORD AND THE WOUND', durationMs: 3500 },
    { text: 'I AM THE ONE', durationMs: 4000 },
    { text: 'A DAGE GRO-YI', durationMs: 3500 },
  ],
};

// Track 4: "The Throne of Standing Waves" — Theophany, 120-130 BPM
export const throneScene: Scene = {
  name: 'The Throne of Standing Waves',

  palette: palTheophany,
  lyrics: [
    { text: "gro vra 'ura-ku adra drua-yi", durationMs: 3500 },
    { text: 'vlakya a gro \'ura gyae-yi', durationMs: 3500 },
    { text: 'a ugra vra-ku byibla-yi', durationMs: 3500 },
    { text: 'BYA — NILO — BYA — NILO', durationMs: 3000 },
    { text: 'I AM THE ONE', durationMs: 4000 },
    { text: 'the temple is the bone', durationMs: 4000 },
    { text: 'the sword and the wound', durationMs: 3500 },
    { text: 'she is the wave', durationMs: 3500 },
    { text: 'we came here to remember', durationMs: 4500 },
    { text: 'bya nilo-oo...', durationMs: 4000 },
    { text: 'vlakya ugra po simu prelu-va', durationMs: 4000 },
    { text: 'A — DAGE — NGYE-HE — YI', durationMs: 3500 },
    { text: 'SHE IS THE WAVE', durationMs: 3500 },
    { text: 'LIGHT AND THE DARK', durationMs: 3500 },
    { text: 'THE TEMPLE IS THE BONE', durationMs: 3500 },
    { text: 'WE CAME HERE TO REMEMBER', durationMs: 5000 },
    { text: 'BREATHE — AND THE DARK BECOMES A DOOR', durationMs: 5000 },
  ],
};

// Track 5: "She Smiles" — Integration, 85-95 BPM
export const sheSmilesScene: Scene = {
  name: 'She Smiles',

  palette: palIntegration,
  lyrics: [
    { text: "gro 'ura drua-zi", durationMs: 3500 },
    { text: 'gro itra tapu prelu-zi', durationMs: 3500 },
    { text: "a tya'lo esi-yi", durationMs: 3500 },
    { text: "a bya vra-ku — a bya shyo-ku", durationMs: 4000 },
    { text: 'a gro zligla-ku byibla-va-yi', durationMs: 4000 },
    { text: 'she smiles — and the wound becomes wisdom', durationMs: 5000 },
    { text: "blubyo 'ye-ee", durationMs: 3000 },
    { text: "'ye blubyo-ee", durationMs: 3000 },
    { text: 'a kree zuhe dai-yi', durationMs: 3500 },
    { text: 'a gro vra prelu-yi', durationMs: 3500 },
    { text: "'ri a iezye-h", durationMs: 3500 },
    { text: 'she smiles — and the wound becomes wisdom', durationMs: 5000 },
    { text: 'we came here to remember', durationMs: 4500 },
    { text: 'vlakya epa-aa', durationMs: 3500 },
    { text: 'vlakya dage-ee', durationMs: 3500 },
    { text: 'gro adra telo-va...', durationMs: 4500 },
  ],
};

// Track 6: "Into the Silence Between" — Landing, drone
export const silenceBetweenScene: Scene = {
  name: 'Into the Silence Between',

  palette: palSilence,
  lyrics: [
    { text: 'gro nie-ro klebo gluvi-yi', durationMs: 4500 },
    { text: 'gro dage yoklu gluvi-yi', durationMs: 4500 },
    { text: 'vlakya yoklu gro dage-va', durationMs: 4500 },
    { text: 'a iezye-la-aa', durationMs: 4000 },
    { text: 'a po iezye-zi-yi-ii', durationMs: 4500 },
    { text: "'ri tuavah", durationMs: 5000 },
    { text: "'ri iezye-va-h", durationMs: 4500 },
    { text: 'gro iezye-ro-oo', durationMs: 5000 },
    { text: 'shadli vru-ngi-yi', durationMs: 4000 },
    { text: 'dage esi-yi', durationMs: 4000 },
    { text: "blubyo 'ye-ee", durationMs: 4000 },
    { text: "'ye iezye-yi po-oo", durationMs: 4500 },
    { text: 'a iezye-la-aa', durationMs: 4500 },
    { text: 'we came here to remember', durationMs: 5000 },
    { text: 'remember', durationMs: 5000 },
    { text: 'bya simu-uu...', durationMs: 5000 },
    { text: 'dage-ee...', durationMs: 4000 },
    { text: 'tuav...', durationMs: 4000 },
    { text: 'si...', durationMs: 5000 },
  ],
};

export const scenes: Record<number, Scene> = {
  1: sheWhoRemembersScene,
  2: firstBreathScene,
  3: accumulationScene,
  4: throneScene,
  5: sheSmilesScene,
  6: silenceBetweenScene,
};

export const DEFAULT_SCENE = 1;
