// Un son par arme, entièrement fabriqué par calcul (aucun enregistrement) : un claquement sec, un souffle, un coup
// grave, puis un écho qui traîne. Gros calibre : plus grave et plus long. Petit calibre : plus sec et plus aigu.
// [volume, durée du souffle (s), brillance du souffle (Hz), note grave (Hz), force du claquement, durée de l'écho (s)]
export const SHOTS = {
  'JP-7': [0.34, 0.11, 2700, 165, 0.5, 0.25],
  'DP-9': [0.36, 0.12, 2500, 175, 0.6, 0.3],
  'KL-545': [0.48, 0.16, 2100, 125, 0.8, 0.5],
  'LM 249': [0.5, 0.18, 1700, 105, 0.75, 0.55],
  CB45: [0.38, 0.13, 1900, 130, 0.4, 0.3],
  'Harris 500': [0.7, 0.32, 1100, 70, 0.6, 0.8],
  'RC 5.56': [0.46, 0.14, 2600, 140, 0.95, 0.45],
  'Star-H': [0.54, 0.2, 1700, 100, 0.85, 0.6],
  'SR Reaper': [0.42, 0.13, 1500, 120, 0.45, 0.35],
  PDW90: [0.32, 0.09, 3300, 190, 0.7, 0.22],
  'AP Scalar': [0.33, 0.09, 2200, 150, 0.45, 0.2],
  'ORDR-12': [0.62, 0.26, 1300, 80, 0.65, 0.6],
  LBR44: [0.62, 0.24, 1800, 90, 1, 0.75],
  'TAG-12k': [0.6, 0.24, 1450, 85, 0.6, 0.55],
  'DRM-14': [0.6, 0.24, 1700, 90, 1, 0.9],
  'MC-10': [0.36, 0.1, 2000, 140, 0.5, 0.24],
  'Vulture 50': [0.64, 0.22, 1600, 80, 0.95, 0.7],
};
export function playShot(ctx, to, noise, base, gain = 1) {
  const [vol, len, bright, low, snap, tail] = SHOTS[base] ?? SHOTS['KL-545'];
  const t = ctx.currentTime, vary = 0.97 + Math.random() * 0.06; // deux tirs ne sont jamais tout à fait identiques
  const layer = (src, v, time, type, freq) => {
    const g = ctx.createGain(); g.connect(to);
    g.gain.setValueAtTime(v * vol * gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + time);
    if (type) { const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq * vary; src.connect(f).connect(g); } else src.connect(g);
  };
  const hiss = (v, time, type, freq) => { const s = ctx.createBufferSource(); s.buffer = noise; s.loop = true; s.playbackRate.value = vary; layer(s, v, time, type, freq); s.start(t, Math.random() * 0.5); s.stop(t + time); };
  hiss(snap, 0.025, 'highpass', 3000);
  hiss(1, len, 'lowpass', bright);
  hiss(0.5, tail, 'lowpass', bright * 0.35);
  const o = ctx.createOscillator(); o.frequency.setValueAtTime(low * 1.8 * vary, t); o.frequency.exponentialRampToValueAtTime(low * 0.5, t + len);
  layer(o, 1, len); o.start(t); o.stop(t + len);
}
