/**
 * Monophonic pitch detection with the McLeod Pitch Method (McLeod & Wyvill,
 * "A Smarter Way to Find Pitch", 2005). The normalized square difference
 * function is built from an FFT autocorrelation, so a frame costs O(n log n)
 * rather than the O(n²) of the direct sum, which matters on phones.
 */

export interface Pitch {
  /** Fundamental frequency in Hz. */
  frequency: number;
  /** Height of the chosen NSDF peak, 0–1. Higher means a cleaner tone. */
  clarity: number;
}

export interface DetectorOptions {
  minFrequency?: number;
  maxFrequency?: number;
  /** Frames quieter than this RMS level are treated as silence. */
  minRms?: number;
  /** Frames whose best peak is lower than this are rejected as noise. */
  minClarity?: number;
}

/** Fraction of the highest NSDF peak the chosen peak must reach (MPM's k). */
const PEAK_THRESHOLD = 0.9;

export class PitchDetector {
  readonly #size: number;
  readonly #sampleRate: number;
  readonly #minFrequency: number;
  readonly #minTau: number;
  readonly #maxTau: number;
  readonly #minRms: number;
  readonly #minClarity: number;
  readonly #fft: FFT;
  readonly #re: Float64Array;
  readonly #im: Float64Array;
  readonly #nsdf: Float64Array;

  constructor(size: number, sampleRate: number, options: DetectorOptions = {}) {
    const {
      // Below G0 (24.5 Hz), the lowest string of a 5-string bass in drop G.
      minFrequency = 22,
      maxFrequency = 4200,
      minRms = 0.003,
      minClarity = 0.8,
    } = options;
    this.#size = size;
    this.#sampleRate = sampleRate;
    this.#minFrequency = minFrequency;
    this.#minTau = Math.max(2, Math.floor(sampleRate / maxFrequency));
    // Past the longest period, leave room for its lobe to come back down, or
    // the peak picking below would discard it. Beyond about three quarters
    // of the window the overlap is too short for the NSDF to mean much.
    this.#maxTau = Math.min(
      Math.ceil((1.5 * sampleRate) / minFrequency),
      Math.floor(size * 0.75),
    );
    this.#minRms = minRms;
    this.#minClarity = minClarity;
    // Zero padding to twice the window turns the FFT's circular correlation
    // into a linear one.
    this.#fft = new FFT(nextPowerOfTwo(size * 2));
    this.#re = new Float64Array(this.#fft.size);
    this.#im = new Float64Array(this.#fft.size);
    this.#nsdf = new Float64Array(this.#maxTau + 1);
  }

  detect(samples: Float32Array): Pitch | null {
    const n = this.#size;
    const re = this.#re;
    const im = this.#im;

    let energy = 0;
    for (let i = 0; i < n; i++) energy += samples[i] * samples[i];
    if (Math.sqrt(energy / n) < this.#minRms) return null;

    // Autocorrelation r(τ) = IFFT(|FFT(x)|²).
    re.fill(0);
    im.fill(0);
    re.set(samples.subarray(0, n));
    this.#fft.transform(re, im);
    for (let i = 0; i < re.length; i++) {
      re[i] = re[i] * re[i] + im[i] * im[i];
      im[i] = 0;
    }
    // The power spectrum is real and even, so a forward FFT is the inverse
    // FFT scaled by its length.
    this.#fft.transform(re, im);
    const scale = 1 / re.length;

    // m(τ) = Σ x[j]² + x[j+τ]² over the overlap, updated incrementally.
    const nsdf = this.#nsdf;
    let m = 2 * energy;
    nsdf[0] = 1;
    for (let tau = 1; tau <= this.#maxTau; tau++) {
      m -= samples[tau - 1] * samples[tau - 1] + samples[n - tau] * samples[n - tau];
      nsdf[tau] = m > 0 ? (2 * re[tau] * scale) / m : 0;
    }

    // Key maxima: the highest point of each positive lobe after the first
    // negative-going zero crossing.
    const peaks: number[] = [];
    let tau = 1;
    while (tau <= this.#maxTau && nsdf[tau] > 0) tau++;
    while (tau <= this.#maxTau) {
      while (tau <= this.#maxTau && nsdf[tau] <= 0) tau++;
      let best = -1;
      while (tau <= this.#maxTau && nsdf[tau] > 0) {
        if (best < 0 || nsdf[tau] > nsdf[best]) best = tau;
        tau++;
      }
      // A lobe cut off by maxTau has no real maximum yet.
      if (best >= this.#minTau && tau <= this.#maxTau) peaks.push(best);
    }
    if (peaks.length === 0) return null;

    let highest = 0;
    for (const peak of peaks) highest = Math.max(highest, nsdf[peak]);
    const chosen = peaks.find((peak) => nsdf[peak] >= PEAK_THRESHOLD * highest)!;

    // Parabolic interpolation around the chosen lag.
    const a = nsdf[chosen - 1];
    const b = nsdf[chosen];
    const c = nsdf[chosen + 1];
    const denominator = a - 2 * b + c;
    const shift = denominator === 0 ? 0 : (0.5 * (a - c)) / denominator;
    const period = chosen + shift;
    const clarity = Math.min(1, b - 0.25 * (a - c) * shift);

    const frequency = this.#sampleRate / period;
    if (clarity < this.#minClarity || frequency < this.#minFrequency) return null;
    return { frequency, clarity };
  }
}

function nextPowerOfTwo(n: number): number {
  return 2 ** Math.ceil(Math.log2(n));
}

/** In-place iterative radix-2 complex FFT of a fixed power-of-two size. */
class FFT {
  readonly size: number;
  readonly #cos: Float64Array;
  readonly #sin: Float64Array;
  readonly #reversed: Uint32Array;

  constructor(size: number) {
    this.size = size;
    this.#cos = new Float64Array(size / 2);
    this.#sin = new Float64Array(size / 2);
    for (let i = 0; i < size / 2; i++) {
      this.#cos[i] = Math.cos((-2 * Math.PI * i) / size);
      this.#sin[i] = Math.sin((-2 * Math.PI * i) / size);
    }
    const bits = Math.log2(size);
    this.#reversed = new Uint32Array(size);
    for (let i = 0; i < size; i++) {
      let r = 0;
      for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
      this.#reversed[i] = r;
    }
  }

  transform(re: Float64Array, im: Float64Array): void {
    const n = this.size;
    for (let i = 0; i < n; i++) {
      const j = this.#reversed[i];
      if (j > i) {
        [re[i], re[j]] = [re[j], re[i]];
        [im[i], im[j]] = [im[j], im[i]];
      }
    }
    for (let half = 1; half < n; half *= 2) {
      const step = n / (half * 2);
      for (let start = 0; start < n; start += half * 2) {
        for (let k = 0; k < half; k++) {
          const wr = this.#cos[k * step];
          const wi = this.#sin[k * step];
          const a = start + k;
          const b = a + half;
          const tr = re[b] * wr - im[b] * wi;
          const ti = re[b] * wi + im[b] * wr;
          re[b] = re[a] - tr;
          im[b] = im[a] - ti;
          re[a] += tr;
          im[a] += ti;
        }
      }
    }
  }
}
