/** sfc32: a small, fast, well-tested PRNG with 128 bits of serialisable state. */
export type RngState = [number, number, number, number];

export class Rng {
  constructor(public s: RngState) {}

  static fromSeed(seed: number): Rng {
    const r = new Rng([seed | 0, 0x9e3779b9 | 0, 0x243f6a88 | 0, 1]);
    for (let i = 0; i < 15; i++) r.u32();
    return r;
  }

  /** Seeded from the platform CSPRNG. Used for every real deal. */
  static random(): Rng {
    const a = crypto.getRandomValues(new Int32Array(4));
    const r = new Rng([a[0]!, a[1]!, a[2]!, a[3]!]);
    for (let i = 0; i < 15; i++) r.u32();
    return r;
  }

  u32(): number {
    const s = this.s;
    const t = (((s[0] + s[1]) | 0) + s[3]) | 0;
    s[3] = (s[3] + 1) | 0;
    s[0] = s[1] ^ (s[1] >>> 9);
    s[1] = (s[2] + (s[2] << 3)) | 0;
    s[2] = (s[2] << 21) | (s[2] >>> 11);
    s[2] = (s[2] + t) | 0;
    return t >>> 0;
  }

  /** Uniform in [0, 1). */
  next(): number {
    return this.u32() / 4294967296;
  }

  /** Uniform integer in [0, n) without modulo bias. */
  int(n: number): number {
    const limit = 4294967296 - (4294967296 % n);
    let x = this.u32();
    while (x >= limit) x = this.u32();
    return x % n;
  }

  shuffle<T>(a: T[]): T[] {
    for (let i = a.length - 1; i > 0; i--) {
      const j = this.int(i + 1);
      const t = a[i]!;
      a[i] = a[j]!;
      a[j] = t;
    }
    return a;
  }

  gauss(): number {
    return Math.sqrt(-2 * Math.log(1 - this.next())) * Math.cos(2 * Math.PI * this.next());
  }
}
