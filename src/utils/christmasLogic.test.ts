import test from 'node:test';
import assert from 'node:assert/strict';
import {
  noteToFreq,
  getTreeOuterRadius,
  computePolaroidAnchors,
  getActiveLyricAtBeat,
  type LyricCue,
} from './christmasLogic';

test('noteToFreq converts standard pitches accurately', () => {
  assert.ok(Math.abs(noteToFreq('A4') - 440) < 1e-6);
  assert.ok(Math.abs(noteToFreq('C4') - 261.625565) < 1e-3);
  assert.ok(Math.abs(noteToFreq('F#5') - 739.988845) < 1e-3);
  assert.ok(Math.abs(noteToFreq('Bb3') - 233.08188) < 1e-3);
  assert.throws(() => noteToFreq('H9'));
});

test('getTreeOuterRadius tapers from wide base to narrow crown', () => {
  const baseRadius = getTreeOuterRadius(-3.5);
  const midRadius = getTreeOuterRadius(0.2);
  const topRadius = getTreeOuterRadius(3.9);
  assert.ok(baseRadius > midRadius, 'base should be wider than middle');
  assert.ok(midRadius > topRadius, 'middle should be wider than top');
  assert.ok(topRadius >= 0.14, 'top radius remains positive');
});

test('computePolaroidAnchors distributes 1 to 24 photos without NaN or collisions', () => {
  const six = computePolaroidAnchors(6);
  assert.equal(six.length, 6);

  for (let i = 0; i < six.length; i++) {
    const a = six[i];
    assert.ok(Number.isFinite(a.treePos.x) && Number.isFinite(a.treePos.y) && Number.isFinite(a.treePos.z));
    assert.ok(Number.isFinite(a.nebulaPos.x) && Number.isFinite(a.nebulaPos.z));
    for (let j = i + 1; j < six.length; j++) {
      const b = six[j];
      const dx = a.treePos.x - b.treePos.x;
      const dy = a.treePos.y - b.treePos.y;
      const dz = a.treePos.z - b.treePos.z;
      const dist = Math.hypot(dx, dy, dz);
      assert.ok(dist > 0.75, `6 cards must stay well-spaced on tree (got ${dist})`);
    }
  }

  // Clamping behavior for > 24
  const maxSet = computePolaroidAnchors(30);
  assert.equal(maxSet.length, 24);
});

test('getActiveLyricAtBeat resolves synchronized bilingual lyrics across loop boundaries', () => {
  const cues: LyricCue[] = [
    { beat: 0, en: 'Jingle bells, jingle bells', zh: '铃儿响叮当，星光满枝头' },
    { beat: 8, en: 'Jingle all the way', zh: '一路欢歌伴雪飞' },
    { beat: 16, en: 'Oh what fun it is to ride', zh: '乘着雪橇迎风驰骋' },
  ];

  assert.equal(getActiveLyricAtBeat(cues, 0, 24)?.zh, '铃儿响叮当，星光满枝头');
  assert.equal(getActiveLyricAtBeat(cues, 11.5, 24)?.en, 'Jingle all the way');
  assert.equal(getActiveLyricAtBeat(cues, 23.9, 24)?.en, 'Oh what fun it is to ride');
  // Wraps around cleanly on next loop
  assert.equal(getActiveLyricAtBeat(cues, 25.0, 24)?.en, 'Jingle bells, jingle bells');
});
