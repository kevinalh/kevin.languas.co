/** Note math in twelve-tone equal temperament, plus instrument tunings. */

const SHARP_NAMES = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];
const FLAT_NAMES = ["C", "D♭", "D", "E♭", "E", "F", "G♭", "G", "A♭", "A", "B♭", "B"];
const LETTER_SEMITONES: Record<string, number> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};

export const DEFAULT_A4 = 440;
export const MIN_A4 = 400;
export const MAX_A4 = 480;

/** Fractional MIDI note number of a frequency; A4 is 69. */
export function frequencyToMidi(frequency: number, a4: number): number {
  return 69 + 12 * Math.log2(frequency / a4);
}

export function midiToFrequency(midi: number, a4: number): number {
  return a4 * 2 ** ((midi - 69) / 12);
}

export interface Note {
  midi: number;
  /** Display spelling without the octave, e.g. "F♯" or "B♭". */
  name: string;
  octave: number;
}

export function pitchClass(midi: number): number {
  return ((midi % 12) + 12) % 12;
}

export function noteFromMidi(midi: number, flats = false): Note {
  return {
    midi,
    name: (flats ? FLAT_NAMES : SHARP_NAMES)[pitchClass(midi)],
    octave: Math.floor(midi / 12) - 1,
  };
}

/**
 * Pitch class and display spelling of a letter with an optional "#" or "b".
 * The octave is that of the natural letter, so "Cb4" is B3 and "B#3" is C4.
 */
export function spell(letter: string, accidental: string, octave: number): Note {
  const upper = letter.toUpperCase();
  const offset = accidental === "#" ? 1 : accidental === "b" ? -1 : 0;
  return {
    midi: (octave + 1) * 12 + LETTER_SEMITONES[upper] + offset,
    name: upper + (accidental === "#" ? "♯" : accidental === "b" ? "♭" : ""),
    octave,
  };
}

/** Parses scientific pitch notation such as "E2", "F#3" or "Bb0". */
export function parseNote(note: string): Note {
  const match = /^([A-G])([#b]?)(-?\d)$/.exec(note);
  if (!match) throw new Error(`Invalid note: ${note}`);
  return spell(match[1], match[2], Number(match[3]));
}
