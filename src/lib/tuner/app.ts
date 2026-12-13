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

/** Settings kept between visits. Tunings are stored as notes with octaves. */
const STORAGE = {
  a4: "tuner:a4",
  tuning: "tuner:strings",
  recent: "tuner:recent-strings",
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

function title(item: Pick<Suggestion, "instrument" | "name">): string {
  return item.name ? `${item.instrument} · ${item.name}` : item.instrument;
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
    reading: byId("reading"),
    stringsGroup: byId("strings-group"),
    strings: byId("strings"),
    a4: byId<HTMLInputElement>("a4"),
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
    ui.strings.replaceChildren(
      ...strings.map((note, index) => {
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.index = String(index);
        button.setAttribute("aria-pressed", String(locked === index));
        button.title = locked === index ? "Unlock" : "Lock to this string";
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
    ui.reading.textContent = described ? title(described) : "Chromatic · tunes any note";
    renderStrings();
  }

  function setA4(value: number, { fromField = false } = {}): void {
    if (!Number.isFinite(value)) return;
    a4 = clampA4(value);
    if (!fromField) ui.a4.value = String(a4);
    storage.set(STORAGE.a4, String(a4));
    renderStrings();
    syncUrl();
  }

  /** Makes a suggestion the active tuning; null means chromatic. */
  function commit(choice: Pick<Suggestion, "strings"> | null): void {
    strings = choice?.strings ?? [];
    described = strings.length ? describe(strings) : undefined;
    locked = null;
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
  let options: (Pick<Suggestion, "strings" | "instrument" | "name"> | null)[] = [];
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
        heading.textContent = option ? title(option) : "Chromatic";
        const notes = document.createElement("span");
        notes.className = "option-notes";
        if (option) {
          for (const note of option.strings) notes.append(noteMarkup(note), " ");
        } else {
          notes.textContent = "Any note";
        }
        item.append(heading, notes);
        return item;
      }),
    );
    const open = options.length > 0;
    ui.suggestions.hidden = !open;
    ui.tuning.setAttribute("aria-expanded", String(open));
    if (open) ui.tuning.setAttribute("aria-activedescendant", `suggestion-${activeOption}`);
    else ui.tuning.removeAttribute("aria-activedescendant");
  }

  function close(): void {
    options = [];
    renderOptions();
  }

  /** Recent tunings, offered when the field is focused but not yet edited. */
  function showRecent(): void {
    const current = formatTuning(strings);
    options = [
      ...(strings.length ? [null] : []),
      ...recent
        .filter((text) => text !== current)
        .map((text) => {
          const recentStrings = readTuning(text)!;
          return { strings: recentStrings, ...describe(recentStrings) };
        }),
    ];
    activeOption = -1;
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
    const text = ui.tuning.value;
    if (!text.trim()) {
      typedA4 = undefined;
      options = [null];
    } else {
      const result = suggest(text, described?.id);
      typedA4 = result.a4;
      options = result.suggestions;
    }
    activeOption = 0;
    renderOptions();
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
  ui.suggestions.addEventListener("pointerdown", (event) => event.preventDefault());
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
    renderStrings();
  });

  ui.a4.addEventListener("input", () => {
    const value = Number(ui.a4.value);
    if (value >= MIN_A4 && value <= MAX_A4) setA4(value, { fromField: true });
  });
  ui.a4.addEventListener("change", () => setA4(Number(ui.a4.value) || a4));

  renderTuning();
  setA4(a4);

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
    if (pitch) {
      pitches.push(frequencyToMidi(pitch.frequency, a4));
      if (pitches.length > HISTORY) pitches.shift();
      lastHeard = now;
    } else if (now - lastHeard > SIGNAL_TIMEOUT) {
      if (ui.display.dataset.signal !== "off") idle();
      setHint("Listening… play a string");
      return;
    }
    if (pitches.length === 0) return;

    const midi = median(pitches);
    let targetIndex = -1;
    let target: Note;
    let cents: number;
    if (strings.length === 0) {
      target = noteFromMidi(Math.round(midi));
      cents = (midi - target.midi) * 100;
    } else {
      // Match by note name first, so a low string the mic hears an octave
      // high still finds its string; octaves only separate repeats such as
      // the two Ds of drop D.
      const distance = (note: Note) =>
        Math.abs(semitonesWithinOctave(midi - note.midi)) + Math.abs(midi - note.midi) / 100;
      targetIndex = locked ?? 0;
      if (locked === null) {
        for (let i = 1; i < strings.length; i++) {
          if (distance(strings[i]) < distance(strings[targetIndex])) targetIndex = i;
        }
      }
      target = strings[targetIndex];
      cents = semitonesWithinOctave(midi - target.midi) * 100;
    }
    if (shownTarget !== target.midi) {
      shownTarget = target.midi;
      shownCents = cents;
    } else {
      shownCents += (cents - shownCents) * (1 - Math.exp(-dt / NEEDLE_SMOOTHING));
    }

    const inTune = Math.abs(shownCents) <= IN_TUNE;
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
