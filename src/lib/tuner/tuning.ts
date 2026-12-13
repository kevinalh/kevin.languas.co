/**
 * Turns whatever a player types into tuning suggestions. A tuning is only its
 * notes with octaves; the instrument is inferred to place the octaves and to
 * label the result. Handles note lists in any spelling ("A# - C# - F# - B -
 * E", "BEADG", "B0 E1 A1 D2 G2"), the start of one ("A# C#"), and names
 * ("drop D", "C standard bass", "DADGAD").
 */
import {
  MAX_A4,
  MIN_A4,
  type Note,
  noteFromMidi,
  parseNote,
  pitchClass,
  spell,
} from "./notes";

export interface Suggestion {
  strings: Note[];
  /** e.g. "5-string bass". */
  instrument: string;
  /** e.g. "Drop A" or "DADGAD", when the tuning has a known name. */
  name?: string;
  /** Template id, used to prefer the same instrument next time. */
  id: string;
  /** Songs known to use it, e.g. "Chinchilla, Gibbon (TTNG)". */
  songs?: string;
  /**
   * Whether the notes are shaped like `instrument` (allowing for the whole
   * thing tuned up or down), so "like a 5-string bass" is a fair comparison.
   * Otherwise the instrument only placed the octaves.
   */
  similar: boolean;
  cost: number;
}

interface Template {
  id: string;
  label: string;
  /** MIDI notes of the standard tuning, lowest string first. */
  strings: number[];
  /** Added to the fit cost; higher for instruments that are less likely. */
  prior: number;
}

const template = (id: string, label: string, notes: string, prior: number): Template => ({
  id,
  label,
  strings: notes.split(" ").map((note) => parseNote(note).midi),
  prior,
});

const TEMPLATES: Template[] = [
  template("bass-4", "4-string bass", "E1 A1 D2 G2", 0),
  template("bass-5", "5-string bass", "B0 E1 A1 D2 G2", 0),
  template("bass-6", "6-string bass", "B0 E1 A1 D2 G2 C3", 1),
  template("guitar-6", "6-string guitar", "E2 A2 D3 G3 B3 E4", 0),
  template("guitar-7", "7-string guitar", "B1 E2 A2 D3 G3 B3 E4", 0.5),
  template("guitar-8", "8-string guitar", "F#1 B1 E2 A2 D3 G3 B3 E4", 0.5),
  template("ukulele", "Ukulele", "G4 C4 E4 A4", 2),
  template("ukulele-baritone", "Baritone ukulele", "D3 G3 B3 E4", 4),
  template("violin", "Violin", "G3 D4 A4 E5", 3),
  template("viola", "Viola", "C3 G3 D4 A4", 3),
  template("cello", "Cello", "C2 G2 D3 A3", 3),
  template("banjo", "Banjo", "G4 D3 G3 B3 D4", 5),
];
const templateById = new Map(TEMPLATES.map((t) => [t.id, t]));

/** Named tunings, found by searching their names. Never shown as a list. */
const CATALOG: {
  id: string;
  /** Defaults to the notes' letters, as in "DADGAD". */
  name?: string;
  notes: string;
  /** Songs that use it, for reference and search. */
  songs?: string;
  aliases?: string;
}[] = [
  { id: "bass-4", name: "Standard", notes: "E1 A1 D2 G2" },
  { id: "bass-4", name: "Drop D", notes: "D1 A1 D2 G2" },
  { id: "bass-4", name: "E♭ standard", notes: "Eb1 Ab1 Db2 Gb2", aliases: "half step down" },
  { id: "bass-4", name: "D standard", notes: "D1 G1 C2 F2", aliases: "whole full step down" },
  { id: "bass-4", name: "Drop C", notes: "C1 G1 C2 F2" },
  { id: "bass-4", name: "C standard", notes: "C1 F1 Bb1 Eb2" },
  { id: "bass-4", name: "B standard", notes: "B0 E1 A1 D2" },
  { id: "bass-4", name: "Drop B", notes: "B0 F#1 B1 E2" },
  { id: "bass-5", name: "Standard", notes: "B0 E1 A1 D2 G2" },
  { id: "bass-5", name: "Drop A", notes: "A0 E1 A1 D2 G2" },
  { id: "bass-5", name: "E♭ standard", notes: "Bb0 Eb1 Ab1 Db2 Gb2", aliases: "half step down" },
  { id: "bass-5", name: "D standard", notes: "A0 D1 G1 C2 F2", aliases: "whole full step down" },
  { id: "bass-5", name: "Drop G", notes: "G0 D1 G1 C2 F2" },
  { id: "bass-5", name: "High C", notes: "E1 A1 D2 G2 C3" },
  { id: "bass-6", name: "Standard", notes: "B0 E1 A1 D2 G2 C3" },
  { id: "bass-6", name: "Drop A", notes: "A0 E1 A1 D2 G2 C3" },
  { id: "guitar-6", name: "Standard", notes: "E2 A2 D3 G3 B3 E4" },
  { id: "guitar-6", name: "Drop D", notes: "D2 A2 D3 G3 B3 E4" },
  {
    id: "guitar-6",
    name: "E♭ standard",
    notes: "Eb2 Ab2 Db3 Gb3 Bb3 Eb4",
    aliases: "half step down",
  },
  {
    id: "guitar-6",
    name: "D standard",
    notes: "D2 G2 C3 F3 A3 D4",
    aliases: "whole full step down",
  },
  { id: "guitar-6", name: "Drop C", notes: "C2 G2 C3 F3 A3 D4" },
  { id: "guitar-6", name: "C standard", notes: "C2 F2 Bb2 Eb3 G3 C4" },
  { id: "guitar-6", name: "Drop B", notes: "B1 F#2 B2 E3 G#3 C#4" },
  { id: "guitar-6", name: "B standard", notes: "B1 E2 A2 D3 F#3 B3" },
  {
    id: "guitar-6",
    name: "Double drop D",
    notes: "D2 A2 D3 G3 B3 D4",
    songs: "Electioneering (Radiohead); Roman Candle, Satellite (Elliott Smith)",
  },
  { id: "guitar-6", name: "DADGAD", notes: "D2 A2 D3 G3 A3 D4" },
  {
    id: "guitar-6",
    name: "Open G",
    notes: "D2 G2 D3 G3 B3 D4",
    songs: "Loomer (my bloody valentine)",
  },
  { id: "guitar-6", name: "Open D", notes: "D2 A2 D3 F#3 A3 D4" },
  { id: "guitar-6", name: "Open E", notes: "E2 B2 E3 G#3 B3 E4" },
  { id: "guitar-6", name: "Open C", notes: "C2 G2 C3 G3 C4 E4" },
  { id: "guitar-7", name: "Standard", notes: "B1 E2 A2 D3 G3 B3 E4" },
  { id: "guitar-7", name: "Drop A", notes: "A1 E2 A2 D3 G3 B3 E4" },
  { id: "guitar-8", name: "Standard", notes: "F#1 B1 E2 A2 D3 G3 B3 E4" },
  { id: "guitar-8", name: "Drop E", notes: "E1 B1 E2 A2 D3 G3 B3 E4" },
  {
    id: "guitar-8",
    name: "E♭ standard",
    notes: "F1 Bb1 Eb2 Ab2 Db3 Gb3 Bb3 Eb4",
    songs: "most songs since Nothing (Meshuggah)",
    aliases: "half step down",
  },
  {
    id: "guitar-7",
    name: "E♭ standard",
    notes: "Bb1 Eb2 Ab2 Db3 Gb3 Bb3 Eb4",
    songs: "Destroy Erase Improve, Chaosphere (Meshuggah)",
    aliases: "half step down",
  },
  {
    id: "guitar-8",
    name: "D standard",
    notes: "E1 A1 D2 G2 C3 F3 A3 D4",
    songs: "Stengah, Glints Collide (Meshuggah)",
    aliases: "whole full step down",
  },
  { id: "guitar-8", notes: "Bb0 Bb1 Eb2 Ab2 Db3 Gb3 Bb3 Eb4", songs: "Spasm (Meshuggah)" },

  // Tunings known from songs, mostly per the Guitar Tunings Database
  // (gtdb.org). They are named by their notes, as DADGAD is; the songs are a
  // reference. Where a source gives only letters, each string takes the
  // octave nearest its standard pitch, with unison pairs kept together.
  {
    id: "guitar-6",
    name: "FACGCE",
    notes: "F2 A2 C3 G3 C4 E4",
    songs: "Never Meant, Stay Home (American Football); Crocodile (TTNG)",
    aliases: "math rock midwest emo fmaj9 for sure this town needs guns",
  },
  {
    id: "guitar-6",
    notes: "D2 A2 E3 A3 C#4 D4",
    songs: "Never Meant, second guitar (American Football)",
    aliases: "rhythm",
  },
  {
    id: "guitar-6",
    notes: "E2 A2 C#3 G#3 B3 E4",
    songs: "But the Regrets Are Killing Me (American Football)",
  },
  {
    id: "guitar-6",
    notes: "D2 A2 D3 A3 C#4 E4",
    songs: "Honestly? (American Football); Gagging Order (Radiohead)",
  },
  {
    id: "guitar-6",
    notes: "E2 A2 D3 A3 B3 E4",
    songs: "You Know I Should Be Leaving Soon (American Football)",
  },
  {
    id: "guitar-6",
    notes: "D2 A2 E3 A3 B3 E4",
    songs: "My Instincts Are the Enemy (American Football)",
  },
  { id: "guitar-6", notes: "F2 Bb2 F3 Bb3 C4 F4", songs: "Heir Apparent (American Football)" },
  { id: "guitar-6", notes: "F2 A2 D3 G3 C4 E4", songs: "For Sure (American Football)" },
  {
    id: "guitar-6",
    notes: "E2 B2 D#3 F#3 B3 D#4",
    songs: "I'll See You When We're Both Not So Emotional (American Football)",
    aliases: "ill were",
  },
  {
    id: "guitar-6",
    notes: "F2 G#2 D#3 F#3 A#3 D#4",
    songs: "Chinchilla, Gibbon (TTNG)",
    aliases: "this town needs guns",
  },
  {
    id: "guitar-6",
    notes: "C2 F2 C3 G3 C4 D#4",
    songs: "Baboon, Lemur (TTNG)",
    aliases: "this town needs guns open cadd11",
  },
  {
    id: "guitar-6",
    notes: "D2 A2 D3 F#3 A3 E4",
    songs: "Panda, Empty Palms (TTNG)",
    aliases: "this town needs guns",
  },
  {
    id: "guitar-6",
    notes: "C2 G2 D3 G3 B3 D4",
    songs: "26 Is Dancier Than 4, And I'll Tell You For Why (TTNG)",
    aliases: "this town needs guns ill if i sit still",
  },
  {
    id: "guitar-6",
    notes: "E2 B2 D#3 F#3 B3 E4",
    songs: "Left Aligned, Adventure Stamina and Anger (TTNG)",
    aliases: "this town needs guns",
  },
  { id: "guitar-6", notes: "E2 A2 D3 F#3 A3 E4", songs: "Elk (TTNG)", aliases: "this town needs guns" },
  { id: "guitar-6", notes: "F2 G#2 D#3 G3 A#3 D#4", songs: "Pig (TTNG)", aliases: "this town needs guns" },
  {
    id: "guitar-6",
    notes: "E2 G2 D3 G3 B3 E4",
    songs: "Sugar Kane, Chapel Hill, Washing Machine (Sonic Youth); Vegetable (Radiohead)",
    aliases: "queen bee and her pals teen age teenage riot",
  },
  {
    id: "guitar-6",
    notes: "F#2 F#2 G3 G3 A3 A3",
    songs: "Schizophrenia, Drunken Butterfly, Tom Violence (Sonic Youth)",
  },
  {
    id: "guitar-6",
    notes: "G2 G2 C3 C3 Bb3 Bb3",
    songs: "I Love Her All the Time, Ghost Bitch (Sonic Youth)",
  },
  {
    id: "guitar-6",
    notes: "G2 G2 D3 D3 G3 G4",
    songs: "Teen Age Riot, Lee's guitar (Sonic Youth)",
    aliases: "teenage ranaldo tunic song for karen open g5",
  },
  {
    id: "guitar-6",
    notes: "G2 A2 B2 D3 E4 G4",
    songs: "Teen Age Riot, Thurston's guitar (Sonic Youth)",
    aliases: "teenage moore",
  },
  { id: "guitar-6", notes: "C2 G2 D3 G3 C4 D4", songs: "Karen Revisited, Stones (Sonic Youth)" },
  {
    id: "guitar-6",
    notes: "C2 G2 D3 A3 C4 D4",
    songs: "What We Know, Thunderclap for Bobby Pyn (Sonic Youth)",
  },
  {
    id: "guitar-6",
    notes: "D2 A2 D3 A3 B3 B3",
    songs: "Junkie's Promise (Sonic Youth)",
    aliases: "junkies karen revisited pavement",
  },
  { id: "guitar-6", notes: "F#2 F#2 F#3 F#3 E4 B3", songs: "Kool Thing (Sonic Youth)" },
  { id: "guitar-6", notes: "A2 C3 C3 G3 G#3 C4", songs: "Silver Rocket (Sonic Youth)" },
  { id: "guitar-6", notes: "E2 G2 D3 G3 E4 D4", songs: "Dirty Boots (Sonic Youth)" },
  { id: "guitar-6", notes: "D2 Eb2 Bb2 Eb3 G3 G4", songs: "Incinerate (Sonic Youth)" },
  {
    id: "guitar-6",
    notes: "E2 A2 D3 G3 A3 E4",
    songs: "Airbag, Nice Dream (Radiohead); Brick by Boring Brick (Paramore)",
  },
  { id: "guitar-6", notes: "D2 A2 D3 G3 C4 D4", songs: "Daydreaming (Radiohead)" },
  { id: "guitar-6", notes: "E2 A2 E3 G3 B3 E4", songs: "Reckoner (Radiohead)" },
  { id: "guitar-6", notes: "D2 B2 D3 G3 B3 E4", songs: "There There (Radiohead)" },
  { id: "guitar-6", notes: "D2 A2 D3 F3 C4 D4", songs: "Optimistic (Radiohead)" },
  { id: "guitar-6", notes: "E2 A2 D3 G3 B3 D4", songs: "I Can't (Radiohead)" },
  {
    id: "guitar-6",
    notes: "C2 G2 C3 G3 B3 E4",
    songs: "These Are My Twisted Words (Radiohead); Memory (Alex G)",
  },
  { id: "guitar-6", notes: "D2 A2 D3 F#3 B3 E4", songs: "Sandy, Snot (Alex G)" },
  {
    id: "guitar-6",
    notes: "D2 A2 D3 A3 B3 E4",
    songs: "Gold Soundz, Stereo, AT&T (Pavement)",
    aliases: "slacker",
  },
  {
    id: "guitar-6",
    notes: "C2 G2 D3 G3 B3 E4",
    songs: "Fight This Generation, Loretta's Scars, Zurich Is Stained (Pavement)",
    aliases: "lorettas",
  },
  { id: "guitar-6", notes: "C2 G2 D3 A3 B3 E4", songs: "Cut Your Hair, Fillmore Jive (Pavement)" },
  { id: "guitar-6", notes: "Eb2 Bb2 D3 F3 Bb3 D4", songs: "Pueblo, Stop Breathin' (Pavement)" },
  {
    id: "guitar-6",
    notes: "C2 G2 C3 E3 G3 C4",
    songs: "Independence Day, Speed Trials, Ballad of Big Nothing (Elliott Smith)",
  },
  { id: "guitar-6", notes: "C2 G2 C3 E3 A3 D4", songs: "Clementine (Elliott Smith)" },
  { id: "guitar-6", notes: "C2 G2 C3 F3 A3 C4", songs: "No Name No. 5 (Elliott Smith)" },
  { id: "guitar-6", notes: "E2 B2 E3 F#3 B3 E4", songs: "Only Shallow (my bloody valentine)" },
  { id: "guitar-6", notes: "F#2 C#3 F#3 A#3 C#4 F#4", songs: "Come In Alone (my bloody valentine)" },
  { id: "guitar-6", notes: "D2 A2 D3 A3 A3 D4", songs: "Sometimes (my bloody valentine)" },
  { id: "guitar-6", notes: "D2 A2 D3 G3 A3 E4", songs: "Don't Ask Why (my bloody valentine)" },
  { id: "guitar-6", notes: "C2 F2 C3 F3 G3 C4", songs: "Who Sees You (my bloody valentine)" },
  {
    id: "guitar-6",
    name: "All fourths",
    notes: "E2 A2 D3 G3 C4 F4",
    songs: "I Can See It (But I Can't Feel It) (my bloody valentine)",
  },
  { id: "guitar-6", name: "Open G minor", notes: "D2 G2 D3 G3 Bb3 D4", songs: "Big Exit (PJ Harvey)" },
  { id: "guitar-6", notes: "C2 G2 C3 G3 Bb3 Eb4", songs: "Horses in My Dreams (PJ Harvey)" },
  { id: "guitar-6", notes: "D2 A2 E3 F#3 B3 E4", songs: "All I Wanted (Paramore)" },
  { id: "ukulele", name: "Standard", notes: "G4 C4 E4 A4", aliases: "gcea uke" },
  { id: "ukulele", name: "Low G", notes: "G3 C4 E4 A4", aliases: "uke" },
  { id: "ukulele-baritone", name: "Standard", notes: "D3 G3 B3 E4", aliases: "uke" },
  { id: "violin", name: "Standard", notes: "G3 D4 A4 E5", aliases: "fiddle" },
  { id: "viola", name: "Standard", notes: "C3 G3 D4 A4" },
  { id: "cello", name: "Standard", notes: "C2 G2 D3 A3" },
  { id: "banjo", name: "Open G", notes: "G4 D3 G3 B3 D4" },
];

/** Lowercase words for name search; "5-string" gives "5" and "string". */
function words(text: string): string[] {
  return normalize(text)
    .toLowerCase()
    .split(/[\s,;:/\-–—()]+/)
    .filter(Boolean);
}

const keyOf = (midis: number[]) => midis.join(",");
const catalog = CATALOG.map((entry) => {
  const strings = entry.notes.split(" ").map(parseNote);
  const instrument = templateById.get(entry.id)!.label;
  const name = entry.name ?? strings.map((s) => s.name).join("");
  return {
    id: entry.id,
    name,
    songs: entry.songs,
    instrument,
    strings,
    key: keyOf(strings.map((s) => s.midi)),
    words: words(`${name} ${instrument} ${entry.aliases ?? ""}`),
    // Searched separately, so a lone note ("g") doesn't find "Alex G".
    songWords: words(
      (entry.songs ?? "").replace(/my bloody valentine/i, "$& mbv"),
    ),
  };
});
const catalogByKey = new Map(catalog.map((entry) => [`${entry.id}:${entry.key}`, entry]));

/** Words that point at an instrument, matched against template id prefixes. */
const HINTS: [RegExp, string][] = [
  [/\bbass\b/i, "bass"],
  [/\bguitars?\b/i, "guitar"],
  [/\b(?:uke|ukulele)\b/i, "ukulele"],
  [/\bbaritone\b/i, "ukulele-baritone"],
  [/\b(?:violin|fiddle)\b/i, "violin"],
  [/\bviola\b/i, "viola"],
  [/\bcello\b/i, "cello"],
  [/\bbanjo\b/i, "banjo"],
];
const HINT_BONUS = 8;
const PREFERRED_BONUS = 1;
const REVERSED_PENALTY = 1.5;
const DROP_PENALTY = 0.5;
/** Completing a partly typed tuning ranks below one that is all there. */
const INCOMPLETE_PENALTY = 1;
const MAX_SUGGESTIONS = 6;
/** G0 (24.5 Hz), about the lowest string anyone tunes to. */
const LOWEST_STRING = 19;
/** Roots (in E-standard terms) whose standard tunings are written with flats. */
const FLAT_ROOTS = new Set([0, 3, 5, 8, 10]);
const E = 4;

interface Token {
  letter: string;
  accidental: string;
  octave?: number;
}

/** Replaces ♯/♭ and spelled-out accidentals with "#" and "b". */
function normalize(text: string): string {
  return text
    .replace(/[♯＃]/g, "#")
    .replace(/♭/g, "b")
    .replace(/\b([A-Ga-g])[\s-]*sharp\b/gi, "$1#")
    .replace(/\b([A-Ga-g])[\s-]*flat\b/gi, "$1b");
}

const A4_PATTERNS = [
  /\bA4?\s*[=:@]\s*(\d{3}(?:[.,]\d+)?)\s*(?:hz)?/i,
  /@?\s*(\d{3}(?:[.,]\d+)?)\s*hz\b/i,
];

function extractA4(text: string): { text: string; a4?: number } {
  for (const pattern of A4_PATTERNS) {
    const match = pattern.exec(text);
    if (!match) continue;
    const a4 = Number(match[1].replace(",", "."));
    if (a4 >= MIN_A4 && a4 <= MAX_A4) return { text: text.replace(match[0], " "), a4 };
  }
  return { text };
}

const TOKEN = /^([A-Ga-g])([#b]?)(\d)?$/;
const RUN = /[A-G][#b]?\d?/g;

function tokenize(body: string): Token[] {
  const tokens: Token[] = [];
  const toToken = (text: string): Token => {
    const [, letter, accidental, octave] = TOKEN.exec(text)!;
    return { letter, accidental, octave: octave === undefined ? undefined : Number(octave) };
  };
  for (const word of body.split(/[\s,;|/\\\-–—>→()[\]{}+.]+/)) {
    if (!word) continue;
    if (TOKEN.test(word)) {
      tokens.push(toToken(word));
    } else if (/^(?:[A-G][#b]?\d?)+$/.test(word)) {
      // Run-together names such as "EADGBE" or "DADGAD". Only capitals
      // count as notes here, so a lowercase "b" is a flat.
      for (const part of word.match(RUN)!) tokens.push(toToken(part));
    }
  }
  return tokens;
}

/** The note a token names, given the MIDI note it should land nearest to. */
function place(token: Token, target: number): Note {
  if (token.octave !== undefined) return spell(token.letter, token.accidental, token.octave);
  const natural = spell(token.letter, token.accidental, 4);
  let offset = pitchClass(natural.midi - target);
  if (offset >= 6) offset -= 12;
  const midi = target + offset;
  // Octave of the written letter, so "Cb" an octave above B3 stays "Cb4".
  const accidental = natural.midi - spell(token.letter, "", 4).midi;
  return { midi, name: natural.name, octave: Math.floor((midi - accidental) / 12) - 1 };
}

/** Tuning down is common and tuning up is rare, so shifts up cost more. */
function shiftCost(shift: number): number {
  return shift <= 0 ? -shift * 0.35 : shift * 0.8;
}

/**
 * Best placements of `tokens` on the first strings of `t`, filling in the
 * rest: the whole instrument shifted, plain and with its lowest string
 * dropped a whole step. When completing, the rest follows from the last note
 * typed, so "A# C#" grows into A# C# F# B E rather than A# D# G# C# F#.
 */
function fit(
  tokens: Token[],
  t: Template,
): { strings: Note[]; cost: number; similar: boolean }[] {
  const partial = tokens.length < t.strings.length;
  const sharps = tokens.some((token) => token.accidental === "#");
  const flatsWritten = tokens.some((token) => token.accidental === "b");
  const results: { strings: Note[]; cost: number; similar: boolean }[] = [];
  for (const drop of [0, -2]) {
    let best = { strings: [] as Note[], cost: Infinity, similar: false };
    for (let shift = -7; shift <= 4; shift++) {
      let cost = shiftCost(shift) + (drop ? DROP_PENALTY : 0);
      let off = 0;
      const targets = t.strings.map((midi, i) => midi + shift + (i === 0 ? drop : 0));
      const placed = tokens.map((token, i) => {
        const note = place(token, targets[i]);
        const weight = partial && i === tokens.length - 1 ? 3 : 1;
        off += Math.abs(note.midi - targets[i]);
        cost += weight * Math.abs(note.midi - targets[i]);
        return note;
      });
      if (cost >= best.cost) continue;
      const flats = sharps ? false : flatsWritten || FLAT_ROOTS.has(pitchClass(E + shift));
      const rest = targets.slice(tokens.length).map((midi) => noteFromMidi(midi, flats));
      // Similar: on average within a semitone per string on bass and guitar,
      // which covers drop and open tunings but not, say, strings in fifths;
      // half that elsewhere, as those are rarely retuned and a re-entrant
      // banjo or ukulele loosely fits all sorts of lists.
      const tolerance = /^(bass|guitar)/.test(t.id) ? 1 : 0.5;
      const similar = off <= Math.max(2, tokens.length * tolerance);
      best = { strings: [...placed, ...rest], cost, similar };
    }
    results.push(best);
  }
  return results;
}

/** Name of a bass or guitar tuning that is standard shifted, or a drop. */
function shapeName(midis: number[], t: Template): string | undefined {
  if (!/^(bass|guitar)/.test(t.id)) return undefined;
  const shift = midis[1] - t.strings[1];
  if (!midis.slice(1).every((midi, i) => midi === t.strings[i + 1] + shift)) return undefined;
  const flats = FLAT_ROOTS.has(pitchClass(E + shift));
  if (midis[0] === t.strings[0] + shift) {
    return shift === 0 ? "Standard" : `${noteFromMidi(E + shift, flats).name} standard`;
  }
  if (midis[0] === t.strings[0] + shift - 2) {
    return "Drop";
  }
  return undefined;
}

function nameOf(strings: Note[], t: Template): string | undefined {
  const midis = strings.map((s) => s.midi);
  const name = catalogByKey.get(`${t.id}:${keyOf(midis)}`)?.name ?? shapeName(midis, t);
  // A drop is named after its lowest string, spelled as written.
  return name === "Drop" ? `Drop ${strings[0].name}` : name;
}

function hintsIn(text: string): string[] {
  return HINTS.filter(([pattern]) => pattern.test(text)).map(([, id]) => id);
}

/** Cost reduction for words in the text and for the instrument used last. */
function bonus(id: string, hints: string[], preferred?: string): number {
  let total = 0;
  for (const hint of hints) if (id.startsWith(hint)) total += HINT_BONUS;
  if (preferred === id) total += PREFERRED_BONUS;
  else if (preferred && id.split("-")[0] === preferred.split("-")[0]) {
    total += PREFERRED_BONUS / 2;
  }
  return total;
}

/** Suggestions from a list of notes, complete or partly typed. */
function fromNotes(tokens: Token[], hints: string[], preferred?: string): Suggestion[] {
  let results: Suggestion[] = [];
  const explicit = tokens.every((token) => token.octave !== undefined);
  for (const t of TEMPLATES) {
    const complete = t.strings.length === tokens.length;
    // Every octave written means every string written: nothing to complete.
    if (!complete && explicit) continue;
    // Partial lists only complete to instruments people retune freely, and
    // are assumed to start from the lowest string; complete lists can be
    // written high to low.
    if (!complete && (t.strings.length < tokens.length || !/^(bass|guitar)/.test(t.id))) continue;
    // With every octave written, the order is as given, unless it runs
    // clearly from high to low.
    const descending =
      explicit && place(tokens[0], 0).midi > place(tokens[tokens.length - 1], 0).midi;
    const orders = !complete
      ? [tokens]
      : explicit
        ? [descending ? tokens.toReversed() : tokens]
        : [tokens, tokens.toReversed()];
    orders.forEach((order, reversed) => {
      for (const { strings, cost, similar } of fit(order, t)) {
        const name = nameOf(strings, t);
        const songs = catalogByKey.get(`${t.id}:${keyOf(strings.map((s) => s.midi))}`)?.songs;
        results.push({
          strings,
          instrument: t.label,
          name,
          songs,
          id: t.id,
          // A known tuning of this instrument is like it by definition.
          similar: similar || name !== undefined,
          cost:
            cost +
            t.prior +
            (reversed ? REVERSED_PENALTY : 0) +
            (complete ? 0 : INCOMPLETE_PENALTY) -
            bonus(t.id, hints, preferred),
        });
      }
    });
  }
  // A fit to an instrument the notes don't resemble places octaves at
  // random, so only resembling, playable ones are offered.
  results = results.filter((result) => result.similar && playable(result.strings));
  if (!results.length && tokens.length >= 2) {
    // Shaped like no instrument we know: each string a little above the
    // last, or exactly as written with octaves.
    const strings: Note[] = [];
    for (const token of tokens) {
      const previous = strings.at(-1)?.midi;
      strings.push(place(token, previous === undefined ? 28 : previous + 5));
    }
    results.push({
      strings,
      instrument: `${tokens.length}-string`,
      id: "custom",
      similar: false,
      cost: 0,
    });
  }
  return results;
}

/** Catalog entries whose name, instrument, or aliases match every query word. */
/**
 * Edit distance between `a` and `b`, counting a swap of two neighbouring
 * letters ("stnad") as one edit, like the other typos.
 */
function editDistance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }
  return d[a.length][b.length];
}

/**
 * Whether `typed` could be the start of `word` with a typo: "stanr" for
 * "standard". One typo from four letters, two from eight; shorter words are
 * too easily close to something else.
 */
function nearPrefix(typed: string, word: string): boolean {
  const allowed = typed.length >= 8 ? 2 : typed.length >= 4 ? 1 : 0;
  if (!allowed) return false;
  // The typed text may be a letter short of or past the matching prefix.
  for (let length = typed.length - allowed; length <= typed.length + allowed; length++) {
    if (length > 0 && length <= word.length && editDistance(typed, word.slice(0, length)) <= allowed) {
      return true;
    }
  }
  return false;
}

/**
 * Catalog tunings whose names, instruments, aliases, or songs contain every
 * typed word, whole or as a prefix. When nothing matches, words with a typo
 * are tried as well, so "stanr" still finds the standard tunings.
 */
function fromNames(query: string[], preferred?: string): Suggestion[] {
  const strict = matchNames(query, preferred, false);
  return strict.length ? strict : matchNames(query, preferred, true);
}

function matchNames(query: string[], preferred: string | undefined, typos: boolean): Suggestion[] {
  if (!query.length) return [];
  const results: Suggestion[] = [];
  const isNote = (word: string) => /^[a-g][#b♯♭]?$/.test(word);
  const onlyNotes = query.every(isNote);
  catalog.forEach((entry, order) => {
    const used = new Set<number>();
    let exact = 0;
    const entryWords = onlyNotes ? entry.words : [...entry.words, ...entry.songWords];
    for (const word of query) {
      let index = entryWords.findIndex((w, i) => !used.has(i) && w === word);
      if (index >= 0) exact++;
      // A note ("a" in "drop a", "f#") is not the start of a word like
      // "american" or a name like "F♯F♯GGAA".
      else if (!isNote(word)) {
        index = entryWords.findIndex((w, i) => !used.has(i) && w.startsWith(word));
        if (index < 0 && typos) {
          index = entryWords.findIndex((w, i) => !used.has(i) && nearPrefix(word, w));
        }
      }
      if (index < 0) return;
      used.add(index);
    }
    results.push({
      strings: entry.strings,
      instrument: entry.instrument,
      name: entry.name,
      songs: entry.songs,
      id: entry.id,
      similar: true,
      // Catalog order (bass first), lifted by whole-word matches and by the
      // instrument used last.
      cost: order / 100 - exact - bonus(entry.id, [], preferred),
    });
  });
  return results;
}

/**
 * Catalog tunings with exactly the typed note names, for letters alone: odd
 * tunings with unison strings ("F# F# G G A A") are too far from any
 * instrument for octaves to be inferred, but the catalog knows them.
 */
function fromCatalogNotes(tokens: Token[], preferred?: string): Suggestion[] {
  if (tokens.some((token) => token.octave !== undefined)) return [];
  const classes = tokens.map((t) => pitchClass(spell(t.letter, t.accidental, 4).midi));
  return catalog
    .filter(
      (entry) =>
        entry.strings.length === classes.length &&
        entry.strings.every((note, i) => pitchClass(note.midi) === classes[i]),
    )
    .map((entry) => ({
      strings: entry.strings,
      instrument: entry.instrument,
      name: entry.name,
      songs: entry.songs,
      id: entry.id,
      similar: true,
      cost: -bonus(entry.id, [], preferred),
    }));
}

const NAMED = {
  standard: /\b([A-G])([#b]?)\s*standard\b/i,
  drop: /\bdrop(?:ped)?\s*([A-G])([#b]?)(?![a-z])/i,
  // Only kept out of the notes, as in "Open D (D A D F# A D)"; the catalog
  // has the open tunings themselves.
  open: /\bopen\s*([A-G])([#b]?)(?![a-z#])/i,
};

/**
 * Rewrites the ways tab sites and guides phrase a tuning ("1/2 step down",
 * "down a whole step", "Standard tuning, capo 2") into words the catalog
 * knows, and drops what doesn't change the open strings.
 */
function canonical(text: string): string {
  return (
    text
      .replace(/(?:\b1\/2|½)[\s-]*(?:a\s+)?(?:step|tone)/gi, "half step")
      .replace(/\b(?:1|one|full)[\s-]*(?:step|tone)\b/gi, "whole step")
      .replace(/\bdown\s+(?:a\s+|one\s+)?(half|whole)[\s-]*(?:step|tone)\b/gi, "$1 step down")
      .replace(/\b(?:half|semi)[\s-]*tone\b/gi, "half step")
      // A capo moves the fingering, not the tuning.
      .replace(/\b(?:no\s+)?capo\b(?:\s*(?:on|at)?\s*(?:\d{1,2}|[ivx]+)(?:st|nd|rd|th)?(?:\s*fret)?)?/gi, " ")
      .replace(/\b(?:tunings?|tuned|tune)\b/gi, " ")
  );
}

/**
 * "Drop X" and "X standard" for any root, on the hinted or preferred bass or
 * guitar, so roots the catalog lacks ("drop A#") still work.
 */
function fromPattern(
  text: string,
  hints: string[],
  count: number | undefined,
  preferred?: string,
): Suggestion[] {
  const standard = NAMED.standard.exec(text);
  const drop = NAMED.drop.exec(text);
  if (!standard && !drop) return [];
  const family =
    hints.find((hint) => hint === "bass" || hint === "guitar") ??
    (preferred?.startsWith("guitar") ? "guitar" : "bass");
  const t =
    TEMPLATES.find((t) => t.id.startsWith(`${family}-`) && t.strings.length === count) ??
    (count === undefined && preferred?.startsWith(family)
      ? templateById.get(preferred)
      : undefined) ??
    TEMPLATES.find((t) => t.id.startsWith(`${family}-`))!;
  const shiftBetween = (from: number, to: number) => {
    const offset = pitchClass(to - from);
    return offset > 4 ? offset - 12 : offset;
  };
  let shift = 0;
  // "X standard" names the note the E string is tuned to.
  if (standard) shift = shiftBetween(E, spell(standard[1], standard[2], 4).midi);
  const midis = t.strings.map((midi) => midi + shift);
  let written = standard?.[2];
  if (drop) {
    // A drop tuning lowers the bottom string a whole step from standard.
    const root = spell(drop[1], drop[2], 4);
    if (!standard) {
      shift = shiftBetween(t.strings[0], root.midi + 2);
      for (let i = 0; i < midis.length; i++) midis[i] = t.strings[i] + shift;
    }
    midis[0] -= 2;
    written = drop[2];
  }
  const flats = written ? written === "b" : FLAT_ROOTS.has(pitchClass(E + shift));
  const strings = midis.map((midi) => noteFromMidi(midi, flats));
  return [
    { strings, instrument: t.label, name: nameOf(strings, t), id: t.id, similar: true, cost: 0 },
  ];
}

/** Whether no string is below the lowest anyone tunes to. */
function playable(strings: Note[]): boolean {
  return strings.every((s) => s.midi >= LOWEST_STRING);
}

/**
 * Best first, keeping the cheapest suggestion for each distinct set of notes
 * and none with a string too low to play.
 */
function rank(suggestions: Suggestion[]): Suggestion[] {
  const seen = new Set<string>();
  return suggestions
    .toSorted((a, b) => a.cost - b.cost)
    .filter(({ strings }) => {
      if (!playable(strings)) return false;
      const key = keyOf(strings.map((s) => s.midi));
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, MAX_SUGGESTIONS);
}

/**
 * The instrument to prefer given a string count: the preferred one's family
 * with that many strings (a bassist with six strings has a six-string bass),
 * else bass for four or five and guitar for six or more.
 */
function withCount(preferred: string | undefined, count: number | undefined) {
  if (count === undefined || templateById.get(preferred ?? "")?.strings.length === count) {
    return preferred;
  }
  const family = preferred?.split("-")[0];
  const sameFamily = TEMPLATES.find(
    (t) => t.id.startsWith(`${family}-`) && t.strings.length === count,
  );
  return sameFamily?.id ?? (count <= 5 ? `bass-${count}` : `guitar-${count}`);
}

/**
 * Suggestions for what has been typed so far, best first, and any reference
 * pitch in it ("A=432", "442 Hz"). `preferred` is the template id of the
 * current tuning, which wins near-ties. `strings` limits suggestions to that
 * many strings, unless the text says otherwise: a count in it ("5 string")
 * takes over, a complete list of other length is still read as typed, and
 * nothing matching means the limit is dropped rather than showing nothing.
 */
export function suggest(
  input: string,
  preferred?: string,
  strings?: number,
): { suggestions: Suggestion[]; a4?: number } {
  const { text, a4 } = extractA4(canonical(normalize(input)));
  const hints = hintsIn(text);
  const countMatch = /\b(\d{1,2})[\s-]*(?:strings?|str)\b/i.exec(text);
  const count = countMatch ? Number(countMatch[1]) : undefined;
  preferred = withCount(preferred, count ?? strings);

  // Names contain note letters ("drop D") that are not strings, and a label
  // such as "Tuning:" comes before the notes.
  let body = text.replace(countMatch?.[0] ?? "", " ");
  for (const pattern of Object.values(NAMED)) body = body.replace(pattern, " ");
  body = body.slice(body.lastIndexOf(":") + 1);
  let tokens = tokenize(body);
  // Tabs list strings top line first, so "high to low" lists start high.
  if (/\bhigh(?:est)?\s*(?:to|-|–|→|>)+\s*low(?:est)?\b/i.test(text)) tokens = tokens.reverse();

  const byCount = (s: Suggestion) => count === undefined || s.strings.length === count;
  const byHint = (s: Suggestion) => !hints.length || hints.some((h) => s.id.startsWith(h));
  const limit = (list: Suggestion[]): Suggestion[] => {
    if (count !== undefined || strings === undefined) return list;
    const typed = tokens.length >= 2 ? tokens.length : undefined;
    const kept = list.filter(
      (s) =>
        playable(s.strings) && (s.strings.length === strings || s.strings.length === typed),
    );
    return kept.length ? kept : list;
  };

  if (tokens.length >= 2) {
    return {
      suggestions: rank(
        limit(
          [...fromCatalogNotes(tokens, preferred), ...fromNotes(tokens, hints, preferred)].filter(
            byCount,
          ),
        ),
      ),
      a4,
    };
  }
  // Name matches come before completions of a lone letter ("d" in "drop d").
  const named = [
    ...fromPattern(text, hints, count ?? strings, preferred),
    ...fromNames(words(text), preferred).filter(byCount).filter(byHint),
  ].map((s) => ({ ...s, cost: s.cost - 100 }));
  const partial = tokens.length === 1 ? fromNotes(tokens, hints, preferred).filter(byCount) : [];
  return { suggestions: rank(limit([...named, ...partial])), a4 };
}

/** Instrument and name for a stored tuning, whose octaves are known. */
export function describe(
  strings: Note[],
): Pick<Suggestion, "instrument" | "name" | "id" | "similar" | "songs"> {
  const tokens: Token[] = strings.map((s) => ({
    letter: s.name[0],
    accidental: s.name.includes("♯") ? "#" : s.name.includes("♭") ? "b" : "",
    octave: s.octave,
  }));
  const [best] = rank(fromNotes(tokens, [], undefined));
  return best ?? { instrument: `${strings.length}-string`, id: "custom", similar: false };
}

/** ASCII text of a tuning with octaves, for URLs and storage. */
export function formatTuning(strings: Note[]): string {
  return strings
    .map(({ name, octave }) => `${name.replace("♯", "#").replace("♭", "b")}${octave}`)
    .join(" ");
}

/** Reads back `formatTuning` output; null if it isn't one. */
export function readTuning(text: string | null): Note[] | null {
  const parts = text?.trim().split(/\s+/) ?? [];
  if (!parts[0] || !parts.every((part) => /^[A-G][#b]?\d$/.test(part))) return null;
  return parts.map(parseNote);
}
