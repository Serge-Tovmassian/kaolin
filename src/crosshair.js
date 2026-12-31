// Code de viseur Rob Run : « TPC1- » puis 21 octets en base64. On le lit, on le vérifie, on en fait un dessin SVG.
export const COLORS = ['237,233,228', '197,251,50', '255,203,61', '255,73,73', '255,150,53', '117,255,218', '227,117,255', '0,166,236', '104,248,53', '232,50,50'];
const within = (v, a, b) => Math.min(b, Math.max(a, v));

export function parseCross(code) {
  const text = /^TPC1-([A-Za-z0-9+/]{28})$/.exec(String(code).trim())?.[1];
  if (!text) return null;
  const b = Array.from(atob(text), (c) => c.charCodeAt(0));
  // le dernier octet est une somme de contrôle : une lettre mal copiée se voit tout de suite
  if (b[20] !== (b.slice(0, 20).reduce((h, v) => (h * 31 + v) & 255, 0) + 129 & 255)) return null;
  if (b[6] > 5 || [b[7], b[12], b[16], b[18]].some((i) => i >= COLORS.length)) return null;
  const has = (byte, bit) => (b[byte] & bit) > 0;
  return {
    dynamic: has(0, 16), onTarget: has(0, 8), outlined: has(0, 4), dotted: has(0, 2),
    alpha: within(b[1], 10, 100) / 100, len: within(b[2] / 10, 0, 20), width: within(b[3] / 10, 1, 6), gap: within(b[4], 5, 30),
    dot: within(b[5] / 10, 1, 8), shape: b[6], color: COLORS[b[7]],
    outline: within(b[8] / 10, 0.5, 3), outlineAlpha: within(b[9], 0, 100) / 100, dotAlpha: within(b[10], 0, 100) / 100,
    moves: has(11, 1), fires: has(11, 2), hideRun: has(11, 4), dotColor: COLORS[b[12]], angle: b[13] + (has(0, 1) ? 256 : 0),
    targetColor: COLORS[b[16]], hitAlpha: within(b[17], 0, 100) / 100, hitColor: COLORS[b[18]],
  };
}

const ARMS = { 1: [90, 270], 2: [0, 90, 180, 270], 4: [60, 180, 300], 5: [90, 180, 270] }; // degrés, 0 = vers le haut
// ponytail: tailles du code prises en pixels écran — limite : l'échelle exacte de Rob Run n'est pas connue — revoir si : une capture du jeu montre un viseur plus grand ou plus petit
export function crossSvg(c, gap = c.gap, target = false) {
  const { len, width: w } = c, o = c.outlined ? c.outline : 0, rgb = target && c.onTarget ? c.targetColor : c.color;
  const shape = (grow, color, alpha) => {
    const paint = c.shape in ARMS ? `fill="rgb(${color})"` : `fill="none" stroke="rgb(${color})" stroke-width="${w + 2 * grow}"`;
    const drawn = c.shape === 0 ? `<circle r="${gap}"/>`
      : c.shape === 3 ? `<rect x="${-gap}" y="${-gap}" width="${2 * gap}" height="${2 * gap}"/>`
        : len ? ARMS[c.shape].map((a) => `<rect x="${-w / 2 - grow}" y="${-gap - len - grow}" width="${w + 2 * grow}" height="${len + 2 * grow}" transform="rotate(${a})"/>`).join('') : '';
    return `<g transform="rotate(${c.angle})" opacity="${alpha}" ${paint}>${drawn}</g>`;
  };
  const dot = (grow, color, alpha) => `<circle r="${c.dot / 2 + grow}" fill="rgb(${color})" opacity="${alpha}"/>`;
  return (o ? shape(o, '0,0,0', c.outlineAlpha) + (c.dotted ? dot(o, '0,0,0', c.outlineAlpha) : '') : '')
    + shape(0, rgb, c.alpha) + (c.dotted ? dot(0, target && c.onTarget ? c.targetColor : c.dotColor, c.dotAlpha) : '');
}
