export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface PolaroidAnchor {
  index: number;
  treePos: Vec3;
  treeRotY: number;
  nebulaPos: Vec3;
  nebulaRotY: number;
}

export interface LyricCue {
  beat: number;
  en: string;
  zh: string;
}

export interface SongScore {
  id: string;
  title: string;
  subtitle: string;
  bpm: number;
  totalBeats: number;
  /** [noteName, startBeat, durationBeats, velocity] */
  melody: Array<[string, number, number, number?]>;
  harmony: Array<[string, number, number, number?]>;
  lyrics: LyricCue[];
}

const NOTE_SEMITONES: Record<string, number> = {
  C: 0,
  'C#': 1,
  Db: 1,
  D: 2,
  'D#': 3,
  Eb: 3,
  E: 4,
  F: 5,
  'F#': 6,
  Gb: 6,
  G: 7,
  'G#': 8,
  Ab: 8,
  A: 9,
  'A#': 10,
  Bb: 10,
  B: 11,
};

/**
 * Converts scientific pitch notation (e.g. "C4", "F#5", "Bb3") to frequency in Hz (A4 = 440Hz).
 */
export function noteToFreq(note: string): number {
  const match = /^([A-G](?:#|b)?)(-?\d+)$/.exec(note.trim());
  if (!match) {
    throw new Error(`Invalid note format: ${note}`);
  }
  const [, pitch, octStr] = match;
  const semitone = NOTE_SEMITONES[pitch];
  const octave = Number(octStr);
  const midi = (octave + 1) * 12 + semitone;
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/**
 * Computes outer-cone radius of the multi-tiered Christmas tree at height y in [-3.6, 4.0].
 */
export function getTreeOuterRadius(y: number, minY = -3.6, maxY = 4.0): number {
  const t = Math.max(0, Math.min(1, (y - minY) / (maxY - minY)));
  const baseProfile = Math.pow(1 - t, 0.88) * 2.95 + 0.14;
  // 7 subtle organic bough tiers
  const tierWave = (1 - t * 0.65) * 0.22 * Math.sin(t * Math.PI * 14);
  return Math.max(0.15, baseProfile + tierWave);
}

/**
 * Computes evenly distributed golden-spiral branch hanging points and 360° nebula gallery slots
 * for 1..24 Polaroid ornaments.
 */
export function computePolaroidAnchors(count: number): PolaroidAnchor[] {
  const clamped = Math.max(1, Math.min(24, Math.floor(count)));
  const anchors: PolaroidAnchor[] = [];
  const goldenAngle = Math.PI * (3 - Math.sqrt(5)); // ~2.39996 rad

  for (let i = 0; i < clamped; i++) {
    const u = clamped === 1 ? 0.45 : (i + 0.5) / clamped;
    // Distribute vertically between y = -2.65 and y = 2.55 so cards frame the prime body of the tree
    const y = -2.35 + u * 4.85;
    const theta = i * goldenAngle * 1.65 + 0.42;
    const outerR = Math.max(getTreeOuterRadius(y), getTreeOuterRadius(y - 1.05)) + 0.34;

    const treePos: Vec3 = {
      x: Math.cos(theta) * outerR,
      y,
      z: Math.sin(theta) * outerR,
    };
    const treeRotY = Math.atan2(treePos.x, treePos.z);

    // Nebula 360-degree gallery ring around camera center (0, 0.4, 0)
    const galleryAngle = (i / clamped) * Math.PI * 2;
    const galleryRadius = clamped > 12 ? 6.8 + (i % 2) * 1.1 : 6.2;
    const galleryY = 0.35 + Math.sin(i * 1.7) * 1.55;
    const nebulaPos: Vec3 = {
      x: Math.cos(galleryAngle) * galleryRadius,
      y: galleryY,
      z: Math.sin(galleryAngle) * galleryRadius,
    };
    // Face inward toward origin/viewer in nebula gallery
    const nebulaRotY = Math.atan2(-nebulaPos.x, -nebulaPos.z);

    anchors.push({
      index: i,
      treePos,
      treeRotY,
      nebulaPos,
      nebulaRotY,
    });
  }

  return anchors;
}

/**
 * Finds the active bilingual lyric cue for a given beat position within a looping song score.
 */
export function getActiveLyricAtBeat(
  lyrics: LyricCue[],
  currentBeat: number,
  totalBeats: number,
): LyricCue | null {
  if (!lyrics.length || totalBeats <= 0) return null;
  const wrappedBeat = ((currentBeat % totalBeats) + totalBeats) % totalBeats;
  let active = lyrics[0];
  for (const cue of lyrics) {
    if (cue.beat <= wrappedBeat + 0.001) {
      active = cue;
    } else {
      break;
    }
  }
  return active;
}
