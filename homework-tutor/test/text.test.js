import test from 'node:test';
import assert from 'node:assert/strict';
import { splitText } from '../src/text.js';
import { speakable } from '../src/voice.js';

const show = (s) => splitText(s).map((p) => `${p.kind}:${p.text}`);

test('powers are never mistaken for bold', () => {
  for (const s of ['2**3 is 8', 'x**2 + y**2', '(a+b)**2 - (c)**2', '2**3**2']) assert.deepEqual(show(s), [`words:${s}`]);
  assert.deepEqual(show('Use `b*h**3/12` here'), ['words:Use ', 'code:b*h**3/12', 'words: here']);
});
test('bold and code blocks still work', () => {
  assert.deepEqual(show('The **slope** is 2'), ['words:The ', 'bold:slope', 'words: is 2']);
  assert.deepEqual(show('Try:\n```py\nx**2\n```'), ['words:Try:\n', 'block:x**2\n']);
  assert.deepEqual(show('```\nunfinished'), ['block:unfinished']);
});
test('powers are read aloud', () => {
  assert.equal(speakable('2**3 is **eight**'), '2 to the power of 3 is eight');
});
