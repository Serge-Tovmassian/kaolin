import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCross, crossSvg } from '../src/crosshair.js';

test('lit le code par défaut de Rob Run', () => {
  const c = parseCross(' TPC1-HlqMFBEeAgAKKGQHAAABAQNkAAPV ');
  assert.deepEqual([c.dynamic, c.onTarget, c.outlined, c.dotted, c.len, c.width, c.gap, c.dot, c.shape, c.alpha], [true, true, true, true, 14, 2, 17, 3, 2, 0.9]);
  assert.equal(c.color, '237,233,228');
  assert.equal(crossSvg(c).match(/<rect/g).length, 8); // quatre traits et leur contour
});
test('forme, couleur et rotation', () => {
  assert.equal(parseCross('TPC1-DGQoDwUeAggFRmQHCAABAQNkAAPf').color, '104,248,53');
  assert.equal(parseCross('TPC1-DGQyDwYeAgEFPGQHAS0BAQNkAAM3').angle, 45);
  assert.equal(parseCross('TPC1-CmSMDwoUAAIKKGQHAgABAQNkAAPN').shape, 0);
});
test('refuse un code abîmé', () => {
  for (const bad of ['', 'bonjour', 'TPC1-HlqMFBEeAgAKKGQHAAABAQNkAAPW', 'TPC1-HlqMFBEeAgAKKGQHAAABAQNkAAP', 'TPC1-GlqMFBEeAgAKKGQHAAABAQNkAAPV', '"><img src=x onerror=alert(1)>']) assert.equal(parseCross(bad), null);
});
