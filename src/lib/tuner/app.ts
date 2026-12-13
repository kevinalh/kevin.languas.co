/** Wires the tuner page: microphone, detection loop, display, and settings. */
import { centsToAngle, GAUGE } from "./gauge";
import {
  DEFAULT_A4,
  frequencyToMidi,
  MAX_A4,
  midiToFrequency,
  MIN_A4,
  type Note,
  noteFromMidi,
} from "./notes";
import { PitchDetector } from "./pitch";
import { describe, formatTuning, readTuning, type Suggestion, suggest } from "./tuning";

/** Within this many cents a note counts as in tune. */
const IN_TUNE = 3;
/** Frames whose median gives the displayed pitch; rejects one-frame blips. */
const HISTORY = 5;
/** How long without a pitch before the display goes idle. */
const SIGNAL_TIMEOUT = 500;
/** Readouts change at most this often so they stay readable. */
const TEXT_INTERVAL = 100;
/** Time constant of the needle's easing, in seconds. */
const NEEDLE_SMOOTHING = 0.08;
const RECENT_LIMIT = 5;
/** Standard tunings offered when the field is empty and any string count goes. */
const STANDARD_DEFAULTS: [number, string][] = [
  [4, "bass-4"],
  [5, "bass-5"],
  [6, "guitar-6"],
];
/** String buttons per row before they wrap. */
const MAX_PER_ROW = 8;
/** How long a string must stay in tune to count as tuned (and unlock). */
const TUNED_HOLD = 800;
/** A tuned string loses its check mark once this many cents off. */
const DETUNED = 10;
/** A pitch returning after this long a silence is a new pluck. */
const NOTE_GAP = 150;
/** A level this many times the recent average is a new pluck. */
const ATTACK_RATIO = 1.8;
/** Time constant of the recent average level, in seconds. */
const LEVEL_SMOOTHING = 0.4;
/** Frames after a pluck over which its string is chosen. */
const SETTLE_FRAMES = 3;
/**
 * A pluck that starts within a semitone of where the last note ended, this
 * soon after it, is the same string again.
 */
const SAME_STRING_WINDOW = 4000;

/** Settings kept between visits. Tunings are stored as notes with octaves. */
const STORAGE = {
  a4: "tuner:a4",
  tuning: "tuner:strings",
  recent: "tuner:recent-strings",
  inOrder: "tuner:auto-lock",
  stringCount: "tuner:string-count",
};

const storage = {
  get(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string): void {
    try {
      localStorage.setItem(key, value);
    } catch {
      // Private browsing or storage disabled; settings just won't persist.
    }
  },
};

function byId<T extends Element = HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing #${id}`);
  return element as unknown as T;
}

function median(values: number[]): number {
  const sorted = values.toSorted((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function formatCents(cents: number): string {
  const rounded = Math.round(cents);
  if (rounded === 0) return "±0¢";
  return `${rounded > 0 ? "+" : "−"}${Math.abs(rounded)}¢`;
}

function clampA4(value: number): number {
  return Math.round(Math.min(MAX_A4, Math.max(MIN_A4, value)) * 10) / 10;
}

function noteMarkup(note: Note): DocumentFragment {
  const fragment = document.createDocumentFragment();
  fragment.append(note.name);
  const octave = document.createElement("sub");
  octave.textContent = String(note.octave);
  fragment.append(octave);
  return fragment;
}

/** Difference in semitones folded into one octave, -6 to just under 6. */
function semitonesWithinOctave(difference: number): number {
  const folded = ((difference % 12) + 12) % 12;
  return folded >= 6 ? folded - 12 : folded;
}

function notesText(strings: Note[]): string {
  return strings.map((s) => s.name).join(" ");
}

/**
 * A tuning's label: its name, then a faint "like a 5-string bass". The
 * instrument is only a comparison, since any instrument can use any tuning.
 */
function label(
  item: Pick<Suggestion, "instrument" | "name" | "similar" | "strings">,
): DocumentFragment {
  const fragment = document.createDocumentFragment();
  if (!item.similar) {
    // Shaped like no instrument we know: no comparison, just the count.
    fragment.append(item.name ?? `${item.strings.length} strings`);
    return fragment;
  }
  const instrument = item.instrument.toLowerCase();
  // "an 8-string guitar", "a ukulele"; "8" and "11" are read with a vowel.
  const article = /^(?:8|11|18|[aeio])/.test(instrument) ? "an" : "a";
  const like = document.createElement("span");
  like.className = "like";
  like.textContent = ` · like ${article} ${instrument}`;
  fragment.append(item.name ?? "Custom tuning", like);
  return fragment;
}

export function start(): void {
  const ui = {
    display: byId("display"),
    noteName: byId("note-name"),
    noteOctave: byId("note-octave"),
    cents: byId("cents"),
    frequency: byId("frequency"),
    needle: byId<SVGGElement>("needle"),
    strobeCoarse: byId("strobe-coarse"),
    strobeFine: byId("strobe-fine"),
    hint: byId("hint"),
    toggle: byId<HTMLButtonElement>("toggle"),
    status: byId("status"),
    tuning: byId<HTMLInputElement>("tuning"),
    suggestions: byId<HTMLUListElement>("suggestions"),
    suggestPanel: byId("suggest-panel"),
    countButtons: [...document.querySelectorAll<HTMLButtonElement>(".count-filter button")],
    reading: byId("reading"),
    lockPill: byId("lock-pill"),
    inOrder: byId<HTMLInputElement>("in-order"),
    stringsGroup: byId("strings-group"),
    strings: byId("strings"),
    a4: byId<HTMLInputElement>("a4"),
    a4Reset: byId<HTMLButtonElement>("a4-reset"),
  };

  // --- State: the strings (notes with octaves) and A4. --------------------

  const params = new URL(location.href).searchParams;
  const savedA4 = Number(params.get("a4") ?? storage.get(STORAGE.a4));
  let a4 = savedA4 ? clampA4(savedA4) : DEFAULT_A4;
  /** The active tuning; empty in chromatic mode. */
  let strings: Note[] =
    readTuning(params.has("t") ? params.get("t") : storage.get(STORAGE.tuning)) ?? [];
  let described = strings.length ? describe(strings) : undefined;
  /** Index into `strings` the user locked, or null to follow the pitch. */
  let locked: number | null = null;
  /** Strings that have held in tune since the tuning or A4 last changed. */
  const tuned = new Set<number>();
  /**
   * Auto-lock: lock each untuned string in turn, low to high, moving on once
   * it's in tune. For big retunes, where every string starts closer to its
   * neighbour's note than its own.
   */
  let inOrder = storage.get(STORAGE.inOrder) === "true";
  /**
   * Strings on the player's instrument, to narrow suggestions; null for any.
   * Until chosen, that of the saved tuning, else a six-string.
   */
  const savedCount = storage.get(STORAGE.stringCount);
  let stringCount: number | null =
    savedCount === "any"
      ? null
      : Number(savedCount) ||
        (strings.length >= 4 && strings.length <= 8 ? strings.length : 6);
  /** In auto-lock, a string was just finished; ignore it until a new pluck. */
  let awaitingPluck = false;
  let recent: string[] = [];
  try {
    const parsed: unknown = JSON.parse(storage.get(STORAGE.recent) ?? "[]");
    if (Array.isArray(parsed)) recent = parsed.filter((t) => readTuning(t));
  } catch {
    recent = [];
  }

  function syncUrl(): void {
    const url = new URL(location.href);
    if (strings.length) url.searchParams.set("t", formatTuning(strings));
    else url.searchParams.delete("t");
    if (a4 !== DEFAULT_A4) url.searchParams.set("a4", String(a4));
    else url.searchParams.delete("a4");
    history.replaceState(null, "", url);
  }

  function renderStrings(): void {
    // At most eight to a row; beyond that, balanced rows (twelve is 6 + 6, not 8 + 4).
    const columns = Math.ceil(strings.length / Math.ceil(strings.length / MAX_PER_ROW));
    ui.strings.style.setProperty("--columns", String(columns));
    ui.strings.toggleAttribute("data-many", columns >= 7);
    ui.strings.replaceChildren(
      ...strings.map((note, index) => {
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.index = String(index);
        button.setAttribute("aria-pressed", String(locked === index));
        if (tuned.has(index)) button.dataset.tuned = "";
        button.title = locked === index ? "Unlock" : "Lock to this string";
        button.setAttribute(
          "aria-label",
          `${note.name}${note.octave}${tuned.has(index) ? ", in tune" : ""}${locked === index ? ", locked" : ""}`,
        );
        const name = document.createElement("span");
        name.className = "string-note";
        name.append(noteMarkup(note));
        const hz = document.createElement("span");
        hz.className = "string-hz";
        hz.textContent = midiToFrequency(note.midi, a4).toFixed(2);
        button.append(name, hz);
        return button;
      }),
    );
    ui.stringsGroup.hidden = strings.length === 0;
  }

  function renderTuning(): void {
    ui.tuning.value = notesText(strings);
    if (described) ui.reading.replaceChildren(label({ ...described, strings }));
    else ui.reading.textContent = "Chromatic · tunes any note";
    renderStrings();
    renderMode();
  }

  function setA4(value: number, { fromField = false } = {}): void {
    if (!Number.isFinite(value)) return;
    const changed = clampA4(value) !== a4;
    a4 = clampA4(value);
    if (!fromField) ui.a4.value = String(a4);
    if (changed) {
      tuned.clear();
      restartSequence();
    }
    storage.set(STORAGE.a4, String(a4));
    const custom = a4 !== DEFAULT_A4;
    ui.a4Reset.hidden = !custom;
    ui.a4.toggleAttribute("data-custom", custom);
    renderStrings();
    syncUrl();
  }

  /** Makes a suggestion the active tuning; null means chromatic. */
  function commit(choice: Pick<Suggestion, "strings"> | null): void {
    strings = choice?.strings ?? [];
    described = strings.length ? describe(strings) : undefined;
    locked = null;
    tuned.clear();
    follow = undefined;
    restartSequence();
    const text = formatTuning(strings);
    storage.set(STORAGE.tuning, text);
    if (text) {
      recent = [text, ...recent.filter((t) => t !== text)].slice(0, RECENT_LIMIT);
      storage.set(STORAGE.recent, JSON.stringify(recent));
    }
    renderTuning();
    syncUrl();
  }

  // --- The tuning field: type, get suggestions, pick one. -----------------

  /** What the open list offers; null stands for chromatic. */
  let options: (Pick<
    Suggestion,
    "strings" | "instrument" | "name" | "similar" | "songs"
  > | null)[] = [];
  let activeOption = 0;
  let typedA4: number | undefined;
  /** Whether the field holds typed text rather than the current tuning. */
  let editing = false;

  function renderOptions(): void {
    ui.suggestions.replaceChildren(
      ...options.map((option, index) => {
        const item = document.createElement("li");
        item.id = `suggestion-${index}`;
        item.role = "option";
        item.dataset.index = String(index);
        item.setAttribute("aria-selected", String(index === activeOption));
        const heading = document.createElement("span");
        heading.className = "option-title";
        if (option) heading.append(label(option));
        else heading.textContent = "Chromatic";
        const notes = document.createElement("span");
        notes.className = "option-notes";
        if (option) {
          for (const note of option.strings) notes.append(noteMarkup(note), " ");
        } else {
          notes.textContent = "Any note";
        }
        item.append(heading, notes);
        if (option?.songs) {
          const songs = document.createElement("span");
          songs.className = "option-songs";
          songs.textContent = `As in ${option.songs}`;
          item.append(songs);
        }
        return item;
      }),
    );
    for (const button of ui.countButtons) {
      const pressed = (Number(button.dataset.count) || null) === stringCount;
      button.setAttribute("aria-pressed", String(pressed));
    }
    const open = options.length > 0;
    ui.suggestPanel.hidden = !open;
    if (open) placePanel();
    ui.tuning.setAttribute("aria-expanded", String(open));
    if (open) ui.tuning.setAttribute("aria-activedescendant", `suggestion-${activeOption}`);
    else ui.tuning.removeAttribute("aria-activedescendant");
  }

  /**
   * Opens the list where there is room, so it never runs past the screen
   * (or the on-screen keyboard) and scrolls along with the page: below the
   * field when it fits, else above, sized to the space.
   */
  function placePanel(): void {
    const viewport = window.visualViewport;
    const height = viewport?.height ?? window.innerHeight;
    const field = ui.tuning.getBoundingClientRect();
    const top = field.top - (viewport?.offsetTop ?? 0);
    const below = height - (top + field.height);
    const above = top;
    const wanted = Math.min(320, ui.suggestPanel.scrollHeight);
    const up = below < wanted + 12 && above > below;
    ui.suggestPanel.toggleAttribute("data-up", up);
    ui.suggestPanel.style.maxHeight = `${Math.max(160, Math.min(320, (up ? above : below) - 12))}px`;
  }
  window.visualViewport?.addEventListener("resize", () => {
    if (!ui.suggestPanel.hidden) placePanel();
  });

  function close(): void {
    options = [];
    renderOptions();
  }

  /**
   * What the list offers before anything is typed: chromatic (unless that's
   * the current mode), recent tunings, then standard tunings for the string
   * count, so a first visit or a cleared field isn't empty or arbitrary.
   */
  function defaultOptions(): (Suggestion | null)[] {
    const seen = new Set([formatTuning(strings)]);
    const fresh = (option: Suggestion) => {
      const key = formatTuning(option.strings);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    };
    const recents = recent
      .map((text) => readTuning(text)!)
      .filter((tuning) => stringCount === null || tuning.length === stringCount)
      .map((tuning) => ({ strings: tuning, ...describe(tuning), cost: 0 }))
      .filter(fresh);
    // With a string count, the standard tunings with that many strings (the
    // instrument in use first); with any, the most common instruments'.
    const standardFor = (count: number, preferred?: string) =>
      suggest("standard", preferred, count).suggestions.filter(
        (option) => option.name === "Standard" && option.strings.length === count,
      );
    const standards = (
      stringCount === null
        ? STANDARD_DEFAULTS.map(([count, id]) => standardFor(count, id).find((o) => o.id === id))
        : standardFor(stringCount, described?.id).slice(0, 2)
    )
      .filter((option): option is Suggestion => option !== undefined)
      .filter(fresh);
    return [...(strings.length ? [null] : []), ...recents, ...standards];
  }

  /** Recent and standard tunings, offered when the field is focused but not yet edited. */
  function showRecent(): void {
    options = defaultOptions();
    activeOption = -1;
    renderOptions();
  }

  /** Suggestions for the typed text. */
  function showSuggestions(): void {
    const text = ui.tuning.value;
    if (!text.trim()) {
      typedA4 = undefined;
      // Chromatic first: clearing the field and pressing Enter tunes any note.
      options = [null, ...defaultOptions().filter((option) => option !== null)];
    } else {
      const result = suggest(text, described?.id, stringCount ?? undefined);
      typedA4 = result.a4;
      options = result.suggestions;
    }
    activeOption = 0;
    renderOptions();
  }

  function choose(index: number): void {
    const option = options[index];
    if (option === undefined) return;
    if (typedA4 !== undefined) setA4(typedA4);
    editing = false;
    commit(option);
    close();
  }

  ui.tuning.addEventListener("focus", () => {
    ui.tuning.select();
    if (!editing) showRecent();
  });

  ui.tuning.addEventListener("input", () => {
    editing = true;
    showSuggestions();
  });

  ui.tuning.addEventListener("keydown", (event) => {
    const count = options.length;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (!count) {
        showRecent();
        return;
      }
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      activeOption = (activeOption + step + count) % count;
      renderOptions();
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (count && activeOption >= 0) choose(activeOption);
      else if (!editing) close();
      ui.tuning.blur();
    } else if (event.key === "Escape") {
      editing = false;
      renderTuning();
      close();
    }
  });

  // Leaving the field takes the best suggestion, so pasting a tuning and
  // tapping start is enough.
  ui.tuning.addEventListener("blur", () => {
    if (editing) {
      if (options.length) choose(Math.max(0, activeOption));
      else {
        editing = false;
        renderTuning();
      }
    }
    close();
  });

  // Keep focus in the field while picking, so blur doesn't pick first.
  ui.suggestPanel.addEventListener("pointerdown", (event) => event.preventDefault());
  for (const button of ui.countButtons) {
    button.addEventListener("click", () => {
      stringCount = Number(button.dataset.count) || null;
      storage.set(STORAGE.stringCount, String(stringCount ?? "any"));
      if (editing) showSuggestions();
      else showRecent();
    });
  }
  ui.suggestions.addEventListener("click", (event) => {
    const item = (event.target as Element).closest<HTMLElement>("[data-index]");
    if (!item) return;
    choose(Number(item.dataset.index));
    ui.tuning.blur();
  });

  ui.strings.addEventListener("click", (event) => {
    const button = (event.target as Element).closest<HTMLButtonElement>("button[data-index]");
    if (!button) return;
    const index = Number(button.dataset.index);
    locked = locked === index ? null : index;
    awaitingPluck = false;
    if (locked !== null) {
      // Locking is for retuning, so start this string over.
      tuned.delete(locked);
      follow = { index: locked, midi: strings[locked].midi, at: performance.now(), slip: 0 };
      inTuneSince = undefined;
    }
    renderStrings();
    renderMode();
  });

  ui.inOrder.addEventListener("change", () => {
    inOrder = ui.inOrder.checked;
    storage.set(STORAGE.inOrder, String(inOrder));
    if (inOrder) restartSequence();
    else {
      locked = null;
      awaitingPluck = false;
      renderStrings();
      renderMode();
    }
  });

  ui.a4.addEventListener("input", () => {
    const value = Number(ui.a4.value);
    if (value >= MIN_A4 && value <= MAX_A4) setA4(value, { fromField: true });
  });
  ui.a4.addEventListener("change", () => setA4(Number(ui.a4.value) || a4));
  ui.a4Reset.addEventListener("click", () => {
    // The button hides itself, so a keyboard user's focus moves to the field
    // (a tap shouldn't, or it would open the on-screen keyboard).
    const keyboard = ui.a4Reset.matches(":focus-visible");
    setA4(DEFAULT_A4);
    if (keyboard) ui.a4.focus();
  });

  renderTuning();
  setA4(a4);
  if (inOrder) restartSequence();

  // --- Audio --------------------------------------------------------------

  let audio:
    | {
        context: AudioContext;
        stream: MediaStream;
        analyser: AnalyserNode;
        detector: PitchDetector;
        buffer: Float32Array<ArrayBuffer>;
      }
    | undefined;
  let frame = 0;
  let wakeLock: WakeLockSentinel | undefined;

  const pitches: number[] = [];
  let lastHeard = -Infinity;
  let lastText = 0;
  let lastFrame = 0;
  let shownCents = 0;
  let shownTarget: number | undefined;
  let coarseOffset = 0;
  let fineOffset = 0;

  /**
   * The string being tuned in auto mode: chosen when a string is plucked and
   * kept while it rings, so gliding a peg past other strings' notes doesn't
   * switch strings. `midi` and `at` are the last pitch heard and when;
   * `slip` is how many octaves off the mic hears it, fixed per pluck.
   */
  let follow: { index: number; midi: number; at: number; slip: number } | undefined;
  /** `follow` as it was when the current pluck started. */
  let previousNote: typeof follow;
  let framesSincePluck = Infinity;
  let level = 0;
  let inTuneSince: number | undefined;

  function renderMode(): void {
    const note = locked === null ? undefined : strings[locked];
    const name = note ? `${note.name}${note.octave}` : "";
    const allTuned = inOrder && strings.length > 0 && tuned.size === strings.length;
    ui.lockPill.hidden = !note && !allTuned;
    ui.lockPill.textContent = note
      ? inOrder
        ? `${name} · string ${locked! + 1} of ${strings.length}`
        : `Locked to ${name}`
      : allTuned
        ? "All strings in tune ✓"
        : "";
    ui.inOrder.checked = inOrder;
  }

  /** The first untuned string after `index`, wrapping around; null if done. */
  function nextUntuned(index: number): number | null {
    for (let step = 1; step <= strings.length; step++) {
      const candidate = (index + step) % strings.length;
      if (!tuned.has(candidate)) return candidate;
    }
    return null;
  }

  /** In auto-lock, starts over from the lowest untuned string. */
  function restartSequence(): void {
    awaitingPluck = false;
    if (inOrder && strings.length) locked = nextUntuned(-1);
    renderStrings();
    renderMode();
  }

  /** The closest string by note name; octaves only separate repeats. */
  function closestString(midi: number): number {
    // A low string the mic hears an octave high still finds its string, and
    // the two Ds of drop D are told apart by octave.
    const distance = (note: Note) =>
      Math.abs(semitonesWithinOctave(midi - note.midi)) + Math.abs(midi - note.midi) / 100;
    let best = 0;
    for (let i = 1; i < strings.length; i++) {
      if (distance(strings[i]) < distance(strings[best])) best = i;
    }
    return best;
  }

  /** Which string the current pitch is for. */
  function pickString(midi: number, now: number): number {
    if (locked !== null) return locked;
    if (follow && framesSincePluck > SETTLE_FRAMES) return follow.index;
    // Just plucked: the same string again if it starts where it left off,
    // otherwise whichever string is closest.
    if (
      previousNote &&
      now - previousNote.at < SAME_STRING_WINDOW &&
      Math.abs(midi - previousNote.midi) < 1
    ) {
      return previousNote.index;
    }
    return closestString(midi);
  }

  /** Marks strings tuned once they hold, and releases a lock when done. */
  function trackTuned(index: number, cents: number, now: number): void {
    if (Math.abs(cents) > IN_TUNE) {
      inTuneSince = undefined;
      if (Math.abs(cents) > DETUNED && tuned.delete(index)) {
        renderStrings();
        renderMode();
      }
      return;
    }
    inTuneSince ??= now;
    if (now - inTuneSince < TUNED_HOLD || tuned.has(index)) return;
    tuned.add(index);
    if (locked === index) {
      if (inOrder) {
        locked = nextUntuned(index);
        // The finished string is still ringing; wait for the next pluck.
        awaitingPluck = locked !== null;
      } else {
        locked = null;
      }
      renderMode();
    }
    renderStrings();
  }

  function setHint(text: string): void {
    if (ui.hint.textContent !== text) ui.hint.textContent = text;
  }

  function idle(): void {
    pitches.length = 0;
    shownTarget = undefined;
    ui.display.dataset.signal = "off";
    ui.display.dataset.tune = "none";
    ui.needle.setAttribute("transform", `rotate(0 ${GAUGE.cx} ${GAUGE.cy})`);
    ui.strings.querySelector("[data-active]")?.removeAttribute("data-active");
  }

  function tick(now: number): void {
    frame = requestAnimationFrame(tick);
    if (!audio) return;
    const dt = Math.min(0.1, (now - lastFrame) / 1000);
    lastFrame = now;

    audio.analyser.getFloatTimeDomainData(audio.buffer);
    const pitch = audio.detector.detect(audio.buffer);

    // A new pluck: sound coming back after a gap, or a sudden jump in level.
    let energy = 0;
    for (const sample of audio.buffer) energy += sample * sample;
    const rms = Math.sqrt(energy / audio.buffer.length);
    const attack = rms > level * ATTACK_RATIO && framesSincePluck > SETTLE_FRAMES;
    level += (rms - level) * (1 - Math.exp(-dt / LEVEL_SMOOTHING));
    framesSincePluck++;

    if (pitch) {
      if (attack || now - lastHeard > NOTE_GAP) {
        framesSincePluck = 0;
        awaitingPluck = false;
        previousNote = follow;
        pitches.length = 0;
        inTuneSince = undefined;
      }
      pitches.push(frequencyToMidi(pitch.frequency, a4));
      if (pitches.length > HISTORY) pitches.shift();
      lastHeard = now;
    } else if (now - lastHeard > SIGNAL_TIMEOUT) {
      if (ui.display.dataset.signal !== "off") idle();
      setHint("Listening… play a string");
      return;
    }
    if (pitches.length === 0) return;
    if (awaitingPluck && locked !== null) {
      const next = strings[locked];
      ui.display.dataset.signal = "off";
      ui.display.dataset.tune = "none";
      ui.noteName.textContent = next.name;
      ui.noteOctave.textContent = String(next.octave);
      ui.cents.textContent = "\u00a0";
      ui.frequency.textContent = `→ ${midiToFrequency(next.midi, a4).toFixed(2)} Hz`;
      setHint(`In tune ✓ · now pluck ${next.name}${next.octave}`);
      return;
    }

    const midi = median(pitches);
    let targetIndex = -1;
    let target: Note;
    let cents: number;
    if (strings.length === 0) {
      target = noteFromMidi(Math.round(midi));
      cents = (midi - target.midi) * 100;
    } else {
      targetIndex = pickString(midi, now);
      target = strings[targetIndex];
      // Whether the mic hears this string an octave off is settled when it's
      // plucked and kept for the note, so a peg turned a long way reads as
      // one continuous distance instead of jumping by an octave midway.
      const sameNote =
        follow?.index === targetIndex && framesSincePluck > SETTLE_FRAMES;
      if (!sameNote) inTuneSince = undefined;
      const slip = sameNote ? follow!.slip : 12 * Math.round((midi - target.midi) / 12);
      follow = { index: targetIndex, midi, at: now, slip };
      cents = (midi - target.midi - slip) * 100;
    }
    if (shownTarget !== target.midi) {
      shownTarget = target.midi;
      shownCents = cents;
    } else {
      shownCents += (cents - shownCents) * (1 - Math.exp(-dt / NEEDLE_SMOOTHING));
    }

    const inTune = Math.abs(shownCents) <= IN_TUNE;
    if (targetIndex >= 0) trackTuned(targetIndex, shownCents, now);
    ui.display.dataset.signal = "on";
    ui.display.dataset.tune = inTune ? "in" : "out";
    ui.needle.setAttribute(
      "transform",
      `rotate(${centsToAngle(shownCents).toFixed(2)} ${GAUGE.cx} ${GAUGE.cy})`,
    );

    // Strobe bands drift by a tenth of a stripe per second per cent.
    coarseOffset = (coarseOffset + (shownCents / 10) * 24 * dt) % 24;
    fineOffset = (fineOffset + (shownCents / 10) * 2 * 24 * dt) % 12;
    ui.strobeCoarse.style.transform = `translateX(${(coarseOffset + 24) % 24}px)`;
    ui.strobeFine.style.transform = `translateX(${(fineOffset + 12) % 12}px)`;

    if (now - lastText < TEXT_INTERVAL) return;
    lastText = now;
    ui.noteName.textContent = target.name;
    ui.noteOctave.textContent = String(target.octave);
    ui.cents.textContent = formatCents(shownCents);
    ui.frequency.textContent = `${midiToFrequency(midi, a4).toFixed(2)} Hz → ${midiToFrequency(target.midi, a4).toFixed(2)}`;
    setHint(inTune ? "In tune" : shownCents < 0 ? "Flat · tune up" : "Sharp · tune down");
    const active = ui.strings.querySelector("[data-active]");
    const next = targetIndex >= 0 ? ui.strings.children[targetIndex] : null;
    if (active !== next) {
      active?.removeAttribute("data-active");
      next?.setAttribute("data-active", "");
    }
  }

  async function keepAwake(): Promise<void> {
    if (!audio || !("wakeLock" in navigator) || document.visibilityState !== "visible") return;
    try {
      wakeLock = await navigator.wakeLock.request("screen");
    } catch {
      // Not allowed (e.g. battery saver); the screen may dim, which is fine.
    }
  }
  document.addEventListener("visibilitychange", keepAwake);

  function setStatus(text: string): void {
    ui.status.textContent = text;
  }

  async function startListening(): Promise<void> {
    if (!navigator.mediaDevices?.getUserMedia) {
      setStatus("This browser can't use the microphone here. Try a current browser over HTTPS.");
      return;
    }
    ui.toggle.disabled = true;
    setStatus("");
    try {
      // Voice processing is built for calls and wrecks pitch: echo
      // cancellation and noise suppression filter the signal, and automatic
      // gain pumps the level. A tuner wants the raw microphone.
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
      const context = new AudioContext({ latencyHint: "interactive" });
      const analyser = context.createAnalyser();
      // About 170 ms of audio: enough periods of a low B to lock on firmly.
      analyser.fftSize = context.sampleRate > 50_000 ? 16_384 : 8192;
      context.createMediaStreamSource(stream).connect(analyser);
      audio = {
        context,
        stream,
        analyser,
        detector: new PitchDetector(analyser.fftSize, context.sampleRate),
        buffer: new Float32Array(analyser.fftSize),
      };
      ui.toggle.textContent = "Stop";
      setHint("Listening… play a string");
      lastFrame = performance.now();
      frame = requestAnimationFrame(tick);
      void keepAwake();
    } catch (error) {
      const name = error instanceof DOMException ? error.name : "";
      setStatus(
        name === "NotAllowedError"
          ? "Microphone access was blocked. Allow it for this site in your browser settings, then try again."
          : name === "NotFoundError"
            ? "No microphone found. Plug one in and try again."
            : "Couldn't start the microphone. Check that no other app is holding it.",
      );
    } finally {
      ui.toggle.disabled = false;
    }
  }

  function stopListening(): void {
    cancelAnimationFrame(frame);
    if (audio) {
      for (const track of audio.stream.getTracks()) track.stop();
      void audio.context.close();
      audio = undefined;
    }
    void wakeLock?.release();
    wakeLock = undefined;
    idle();
    ui.toggle.textContent = "Start tuning";
    setHint("Tap start, then play a string");
  }

  ui.toggle.addEventListener("click", () => {
    if (audio) stopListening();
    else void startListening();
  });

  if (import.meta.env.PROD && "serviceWorker" in navigator) {
    navigator.serviceWorker.register("/tuner/sw.js", { scope: "/tuner" }).catch(() => {
      // Offline support is a bonus; the tuner works without it.
    });
  }
}
