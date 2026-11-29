// @ts-nocheck -- ported unchanged from the Cutcode prototype, where the same file is covered by node:test unit tests.
// Pure analysis algorithms. No DOM: they work on plain numbers/arrays so they
// can be tested in Node and reused by plugins or a worker.
//
// A "sample" is { t, gray: Uint8Array|number[] (thumbnail luma), r, g, b } where
// r/g/b are the mean channel values 0..255 of the same thumbnail.

const mean = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0);
const std = (a) => {
  if (a.length < 2) return 0;
  const m = mean(a);
  return Math.sqrt(mean(a.map((v) => (v - m) ** 2)));
};
const median = (a) => {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const stats = { mean, std, median };

// Box-average RGBA pixel data (w x h) down by an integer factor into a sample
// signature. Averaging (instead of letting the canvas alias) keeps fine detail
// from looking like motion, which is what makes cut detection reliable.
export function downsample(data, w, h, factor) {
  const ow = Math.floor(w / factor);
  const oh = Math.floor(h / factor);
  const gray = new Uint8Array(ow * oh);
  let R = 0, G = 0, B = 0, S = 0;
  const area = factor * factor;
  for (let oy = 0; oy < oh; oy++) {
    for (let ox = 0; ox < ow; ox++) {
      let r = 0, g = 0, b = 0;
      for (let y = 0; y < factor; y++) {
        let i = ((oy * factor + y) * w + ox * factor) * 4;
        for (let x = 0; x < factor; x++, i += 4) {
          r += data[i];
          g += data[i + 1];
          b += data[i + 2];
        }
      }
      r /= area; g /= area; b /= area;
      gray[oy * ow + ox] = (r * 0.299 + g * 0.587 + b * 0.114) | 0;
      R += r; G += g; B += b;
      const mx = Math.max(r, g, b);
      S += mx ? (mx - Math.min(r, g, b)) / mx : 0; // per-block saturation
    }
  }
  const n = ow * oh || 1;
  return { gray, r: R / n, g: G / n, b: B / n, sat: S / n, w: ow, h: oh };
}

export function diffSamples(a, b) {
  const n = Math.min(a.gray.length, b.gray.length);
  if (!n) return 0;
  let s = 0;
  for (let i = 0; i < n; i++) s += Math.abs(a.gray[i] - b.gray[i]);
  return s / n / 255;
}

export function frameDiffs(samples) {
  const d = [0];
  for (let i = 1; i < samples.length; i++) d.push(diffSamples(samples[i - 1], samples[i]));
  return d;
}

// Scene cuts: a frame difference that is both large in absolute terms and an
// outlier against its neighbours (so fast camera motion is not mistaken for a cut).
export function detectCuts(samples, { sensitivity = 1, minGap = 0.6 } = {}) {
  if (samples.length < 3) return [];
  const d = frameDiffs(samples);
  const body = d.slice(1);
  const base = median(body);
  // Robust spread (MAD): the cuts themselves must not inflate the threshold.
  const mad = median(body.map((v) => Math.abs(v - base))) * 1.4826;
  // Absolute floor is low on purpose: dark-to-dark cuts measure ~0.09 against a
  // ~0.02 noise floor. Outlier tests below do the real discrimination.
  const thr = Math.max(0.045 / sensitivity, base + 8 * mad / Math.sqrt(sensitivity), base * 4);
  const cuts = [];
  for (let i = 1; i < d.length; i++) {
    if (d[i] < thr) continue;
    const neigh = [d[i - 2], d[i - 1], d[i + 1], d[i + 2]].filter((v) => v !== undefined && v !== d[i]);
    const local = mean(neigh);
    if (d[i] < local * 2.2) continue;
    // Persistence: after a real cut the new scene stays different. A flash or a
    // passing object returns to the previous look, so frame i+1 matches frame i-1.
    // (Compare i-2 with i+1 so the frame right after a flash is rejected too.)
    if (samples[i + 1] && diffSamples(samples[Math.max(0, i - 2)], samples[i + 1]) < d[i] * 0.5) continue;
    const t = (samples[i - 1].t + samples[i].t) / 2;
    if (cuts.length && t - cuts[cuts.length - 1].t < minGap) {
      if (d[i] > cuts[cuts.length - 1].strength) cuts[cuts.length - 1] = { t, strength: d[i] };
      continue;
    }
    cuts.push({ t, strength: d[i] });
  }
  return cuts;
}

// Motion energy per sample, with cut frames removed so a hard cut isn't "motion".
export function motionSeries(samples, cuts = []) {
  const d = frameDiffs(samples);
  const cutTimes = cuts.map((c) => c.t);
  return samples.map((s, i) => {
    const near = cutTimes.some((ct) => Math.abs(ct - s.t) < (samples[1] ? samples[1].t - samples[0].t : 0.3));
    return { t: s.t, motion: near ? 0 : d[i] };
  });
}

export function segmentsFromCuts(cuts, duration) {
  const pts = [0, ...cuts.map((c) => c.t), duration];
  const segs = [];
  for (let i = 0; i < pts.length - 1; i++) {
    if (pts[i + 1] - pts[i] > 0.05) segs.push({ start: pts[i], end: pts[i + 1] });
  }
  return segs;
}

export function segmentMotion(seg, motion) {
  const vals = motion.filter((m) => m.t >= seg.start && m.t < seg.end).map((m) => m.motion);
  return mean(vals);
}

// Audio: peaks in an RMS envelope (one value per `hop` seconds).
export function detectPeaks(env, hop, { k = 1.4, minGap = 0.4, minLevel = 0.02 } = {}) {
  if (!env.length) return [];
  const m = mean(env);
  // A peak must stand out statistically (mean + k*std), clearly above the typical
  // level (3x median, so steady noise ripples do not count) and be audible at all.
  const thr = Math.max(m + k * std(env), 3 * median(Array.from(env)), minLevel);
  const peaks = [];
  for (let i = 1; i < env.length - 1; i++) {
    if (env[i] < thr || env[i] < env[i - 1] || env[i] < env[i + 1]) continue;
    const t = i * hop;
    const last = peaks[peaks.length - 1];
    if (last && t - last.t < minGap) {
      if (env[i] > last.level) peaks[peaks.length - 1] = { t, level: env[i] };
      continue;
    }
    peaks.push({ t, level: env[i] });
  }
  return peaks;
}

export function rmsEnvelope(channel, sampleRate, hop = 0.05) {
  const win = Math.max(1, Math.floor(sampleRate * hop));
  const out = new Float32Array(Math.ceil(channel.length / win));
  for (let i = 0; i < out.length; i++) {
    let s = 0;
    const a = i * win;
    const b = Math.min(channel.length, a + win);
    for (let j = a; j < b; j++) s += channel[j] * channel[j];
    out[i] = Math.sqrt(s / Math.max(1, b - a));
  }
  return out;
}

/* ------------------------------ color + exposure ------------------------------ */

export function colorStats(samples) {
  if (!samples.length) return { luma: 0.5, contrast: 0.2, sat: 0.3, cast: 0, r: 0, g: 0, b: 0 };
  const lumas = samples.map((s) => mean(s.gray) / 255);
  const r = mean(samples.map((s) => s.r));
  const g = mean(samples.map((s) => s.g));
  const b = mean(samples.map((s) => s.b));
  const contrasts = samples.map((s) => std(Array.from(s.gray)) / 255);
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  // Prefer true per-pixel saturation; the saturation of the *average* color
  // collapses toward gray on multicolor frames.
  const sats = samples.map((s) => s.sat).filter((v) => typeof v === 'number');
  return {
    luma: mean(lumas),
    contrast: mean(contrasts),
    sat: sats.length ? mean(sats) : mx ? (mx - mn) / mx : 0,
    cast: (r - b) / 255, // >0 warm, <0 cool
    r,
    g,
    b,
  };
}

// Turns measurements into an explainable list of fixes.
export function suggestCorrection(st) {
  const fx = [];
  const why = [];
  if (st.luma < 0.34) {
    const amt = clamp((0.42 - st.luma) * 1.1, 0.05, 0.4);
    fx.push({ type: 'brightness', params: { amount: +amt.toFixed(2) } });
    why.push(`Footage is dark (average brightness ${(st.luma * 100).toFixed(0)}%), lifting exposure`);
  } else if (st.luma > 0.68) {
    const amt = clamp((0.58 - st.luma) * 1.1, -0.35, -0.05);
    fx.push({ type: 'brightness', params: { amount: +amt.toFixed(2) } });
    why.push(`Footage is bright (average brightness ${(st.luma * 100).toFixed(0)}%), pulling exposure down`);
  }
  if (st.contrast < 0.13) {
    fx.push({ type: 'contrast', params: { amount: +clamp((0.18 - st.contrast) * 2.2, 0.05, 0.3).toFixed(2) } });
    why.push('Image looks flat, adding contrast');
  } else if (st.contrast > 0.32) {
    fx.push({ type: 'contrast', params: { amount: -0.1 } });
    why.push('Contrast is very harsh, easing it slightly');
  }
  if (st.sat < 0.18) {
    fx.push({ type: 'saturation', params: { amount: 0.2 } });
    why.push('Colors look washed out, boosting saturation');
  } else if (st.sat > 0.65) {
    fx.push({ type: 'saturation', params: { amount: -0.12 } });
    why.push('Colors are very saturated, pulling them back');
  }
  if (Math.abs(st.cast) > 0.06) {
    const amt = +clamp(Math.abs(st.cast) * 1.6, 0.05, 0.25).toFixed(2);
    fx.push({ type: 'tint', params: { amount: amt, color: st.cast > 0 ? '#6aa8ff' : '#ffb066' } });
    why.push(`Color cast leans ${st.cast > 0 ? 'warm' : 'cool'}, balancing it`);
  }
  return { effects: fx, reasons: why };
}

/* ------------------------------ smart tags ------------------------------ */

export function smartTags({ stats: st, motionAvg = 0, cuts = [], duration = 0, peaks = [], audioLevel = null, faces = null, kind = 'video' }) {
  const tags = new Set();
  tags.add(kind);
  if (kind === 'video') {
    if (motionAvg > 0.09) tags.add('action');
    else if (motionAvg < 0.015) tags.add('static');
    else tags.add('movement');
    if (cuts.length >= 2) tags.add('multi-scene');
    if (st) {
      if (st.luma < 0.3) tags.add('dark');
      else if (st.luma > 0.68) tags.add('bright');
      if (st.contrast < 0.12) tags.add('flat');
      if (st.cast > 0.06) tags.add('warm');
      else if (st.cast < -0.06) tags.add('cool');
      if (st.sat < 0.15) tags.add('muted');
      if (st.g > st.r * 1.1 && st.g > st.b * 1.1) tags.add('green');
      if (st.b > st.r * 1.15 && st.b > st.g * 1.05) tags.add('blue-sky-or-water');
    }
  }
  if (audioLevel !== null) {
    if (audioLevel < 0.005) tags.add('silent');
    else if (audioLevel > 0.12) tags.add('loud');
    if (duration > 0 && peaks.length / duration > 0.8) tags.add('beat-heavy');
  }
  if (faces !== null && faces > 0) {
    tags.add('face');
    if (faces > 1) tags.add('group');
    if (motionAvg < 0.03) tags.add('talking-head');
  }
  if (duration > 0) tags.add(duration < 4 ? 'short' : duration > 30 ? 'long' : 'medium');
  return [...tags];
}

/* ------------------------------ auto clipping ------------------------------ */
// Produces a list of { in, out, score, reason } source ranges for an asset.

function windowScore(motion, a, b) {
  const v = motion.filter((m) => m.t >= a && m.t < b).map((m) => m.motion);
  return mean(v);
}

export function planAutoClips(analysis, duration, opts = {}) {
  const { mode = 'scenes', minLen = 1, maxLen = 6, targetDuration = null, pre = 0.6, post = 1.4 } = opts;
  const motion = analysis.motion || [];
  const cuts = analysis.cuts || [];
  let ranges = [];

  if (mode === 'scenes') {
    for (const seg of segmentsFromCuts(cuts, duration)) {
      if (seg.end - seg.start < minLen) continue;
      const len = Math.min(maxLen, seg.end - seg.start);
      // keep the liveliest window inside long scenes
      let best = seg.start;
      if (seg.end - seg.start > maxLen) {
        let bs = -1;
        for (let s = seg.start; s + len <= seg.end + 1e-6; s += 0.5) {
          const sc = windowScore(motion, s, s + len);
          if (sc > bs) {
            bs = sc;
            best = s;
          }
        }
      }
      ranges.push({
        in: best,
        out: best + len,
        score: windowScore(motion, best, best + len) + 0.02,
        reason: 'scene',
      });
    }
  } else if (mode === 'peaks') {
    const peaks = analysis.peaks || [];
    for (const p of peaks) {
      ranges.push({
        in: Math.max(0, p.t - pre),
        out: Math.min(duration, p.t + post),
        score: p.level,
        reason: 'audio peak',
      });
    }
    ranges = mergeOverlaps(ranges);
  } else if (mode === 'motion') {
    const len = Math.min(maxLen, Math.max(minLen, 3));
    const wins = [];
    for (let s = 0; s + len <= duration + 1e-6; s += 0.5) {
      wins.push({ in: s, out: s + len, score: windowScore(motion, s, s + len), reason: 'high motion' });
    }
    wins.sort((a, b) => b.score - a.score);
    const picked = [];
    for (const w of wins) {
      if (picked.some((p) => w.in < p.out && w.out > p.in)) continue;
      if (w.score <= 0.01) continue;
      picked.push(w);
      if (picked.length >= 12) break;
    }
    ranges = picked.sort((a, b) => a.in - b.in);
  }

  ranges = ranges.filter((r) => r.out - r.in >= Math.min(minLen, 0.5));
  if (targetDuration) {
    const byScore = [...ranges].sort((a, b) => b.score - a.score);
    const chosen = [];
    let total = 0;
    for (const r of byScore) {
      const len = r.out - r.in;
      if (total + len > targetDuration * 1.05 && chosen.length) continue;
      chosen.push(r);
      total += len;
      if (total >= targetDuration) break;
    }
    ranges = chosen.sort((a, b) => a.in - b.in);
  }
  return ranges;
}

export function mergeOverlaps(ranges) {
  const s = [...ranges].sort((a, b) => a.in - b.in);
  const out = [];
  for (const r of s) {
    const last = out[out.length - 1];
    if (last && r.in <= last.out) {
      last.out = Math.max(last.out, r.out);
      last.score = Math.max(last.score, r.score);
    } else out.push({ ...r });
  }
  return out;
}
