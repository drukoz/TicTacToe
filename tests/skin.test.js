import test from 'node:test';
import assert from 'node:assert/strict';

import {
  SKIN_KEY,
  NAME_MAX,
  DEFAULT_SKIN,
  normalizeColor,
  normalizeName,
  shadeColor,
  headColor,
  makeSkin,
  parseSkin,
  serializeSkin,
} from '../skin.js';

/** Split a lowercase '#rrggbb' into its three numeric channels. */
function channels(hex) {
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];
}

test('constants match the contract and are frozen', () => {
  assert.equal(SKIN_KEY, 'snake.skin');
  assert.equal(NAME_MAX, 16);
  assert.deepEqual({ ...DEFAULT_SKIN }, { name: 'Snake', color: '#4ade80' });
  assert.ok(Object.isFrozen(DEFAULT_SKIN));
});

test('skin.js is DOM/storage-free and exports exactly the contract', async () => {
  const source = await import('node:fs/promises').then((fs) =>
    fs.readFile(new URL('../skin.js', import.meta.url), 'utf8'),
  );
  assert.ok(!/^\s*import\s/m.test(source), 'no import statements');
  assert.ok(!/require\(/.test(source), 'no require calls');
  assert.ok(
    !/\b(document|window|navigator|globalThis|localStorage)\b/.test(source),
    'no DOM or storage access',
  );
  assert.ok(
    !/\b(setTimeout|setInterval|requestAnimationFrame|Date\.now|performance)\b/.test(source),
    'no timers or clocks',
  );
  const names = Object.keys(await import('../skin.js')).sort();
  assert.deepEqual(names, [
    'DEFAULT_SKIN',
    'NAME_MAX',
    'SKIN_KEY',
    'headColor',
    'makeSkin',
    'normalizeColor',
    'normalizeName',
    'parseSkin',
    'serializeSkin',
    'shadeColor',
  ]);
});

test('normalizeColor accepts 3- and 6-digit hex, any case, with whitespace', () => {
  assert.equal(normalizeColor('#4ade80'), '#4ade80');
  assert.equal(normalizeColor('#abc'), '#aabbcc');
  assert.equal(normalizeColor('#ABC'), '#aabbcc');
  assert.equal(normalizeColor('#A1B2C3'), '#a1b2c3');
  assert.equal(normalizeColor('#fff'), '#ffffff');
  assert.equal(normalizeColor('  #4ade80  '), '#4ade80');
  assert.equal(normalizeColor('\t#abc\n'), '#aabbcc');
  assert.equal(normalizeColor('#000'), '#000000');
});

test('normalizeColor rejects everything else with null', () => {
  for (const bad of ['red', '#12345', '#ggg', '#1234567', '4ade80', '#', '', 'rgb(1,2,3)']) {
    assert.equal(normalizeColor(bad), null, `string ${JSON.stringify(bad)}`);
  }
  for (const bad of [42, null, undefined, {}, [], true, ['#4ade80']]) {
    assert.equal(normalizeColor(bad), null, `non-string ${String(bad)}`);
  }
});

test('normalizeName trims, collapses whitespace and removes control chars', () => {
  assert.equal(normalizeName('  Ada  '), 'Ada');
  assert.equal(normalizeName('a   b'), 'a b');
  assert.equal(normalizeName('a \t\n b'), 'a b'); // tabs/newlines are control chars, dropped
  assert.equal(normalizeName('a   b   c'), 'a b c');
  assert.equal(normalizeName('a\u0000b\u007Fc'), 'abc'); // NUL and DEL removed
  assert.equal(normalizeName('S\u0001ssnake'), 'Sssnake'); // control char dropped
});

test('normalizeName cuts to NAME_MAX code points without splitting an emoji', () => {
  const long = 'abcdefghijklmnopqrst'; // 20 ASCII chars
  assert.equal(normalizeName(long), 'abcdefghijklmnop'); // first 16
  assert.equal(Array.from(normalizeName(long)).length, NAME_MAX);

  const snakes = '🐍'.repeat(20); // 20 emoji = 40 UTF-16 units
  const cut = normalizeName(snakes);
  assert.equal(Array.from(cut).length, NAME_MAX, '16 code points kept');
  assert.equal(cut, '🐍'.repeat(16), 'no half emoji at the cut');

  // A trailing space created by the cut is trimmed away.
  const padded = 'abcdefghijklmno pqrst'; // 16th code point is a space
  assert.equal(normalizeName(padded), 'abcdefghijklmno');
});

test('normalizeName falls back to the default for blank and non-strings', () => {
  for (const blank of ['', '   ', '\t\n', '\u0000', '  \t  ']) {
    assert.equal(normalizeName(blank), 'Snake', `blank ${JSON.stringify(blank)}`);
  }
  for (const bad of [42, null, undefined, {}, [], true, NaN]) {
    assert.equal(normalizeName(bad), 'Snake', `non-string ${String(bad)}`);
  }
});

test('shadeColor endpoints: 0, -1, 1 and a mid value', () => {
  assert.equal(shadeColor('#4ade80', 0), '#4ade80');
  assert.equal(shadeColor('#4ade80', -1), '#000000');
  assert.equal(shadeColor('#4ade80', 1), '#ffffff');
  assert.equal(shadeColor('#4ade80', 0.5), '#a5efc0');
  assert.equal(shadeColor('#4ade80', -0.5), '#256f40');
  // Endpoints hold for any base, and a 3-digit base is expanded first.
  assert.equal(shadeColor('#abc', 1), '#ffffff');
  assert.equal(shadeColor('#abc', -1), '#000000');
});

test('shadeColor clamps the amount: 5 behaves like 1, -5 like -1', () => {
  assert.equal(shadeColor('#4ade80', 5), shadeColor('#4ade80', 1));
  assert.equal(shadeColor('#4ade80', 5), '#ffffff');
  assert.equal(shadeColor('#4ade80', -5), shadeColor('#4ade80', -1));
  assert.equal(shadeColor('#4ade80', -5), '#000000');
  assert.equal(shadeColor('#4ade80', 1.75), '#ffffff');
  // A non-finite amount leaves the colour untouched.
  assert.equal(shadeColor('#4ade80', Number.NaN), '#4ade80');
});

test('shadeColor of an invalid hex shades the default colour', () => {
  assert.equal(shadeColor('red', 0), DEFAULT_SKIN.color);
  assert.equal(shadeColor(null, 1), '#ffffff');
  assert.equal(shadeColor(42, -1), '#000000');
  assert.equal(shadeColor(undefined, 0.5), shadeColor(DEFAULT_SKIN.color, 0.5));
});

test('headColor of the default is darker on every channel', () => {
  const body = DEFAULT_SKIN.color;
  const head = headColor(body);
  assert.equal(head, shadeColor(body, -0.45));
  const bodyChannels = channels(body);
  const headChannels = channels(head);
  assert.equal(headChannels.length, 3);
  headChannels.forEach((value, i) => {
    assert.ok(value <= bodyChannels[i], `channel ${i} is not brighter`);
  });
  assert.ok(
    headChannels.some((value, i) => value < bodyChannels[i]),
    'at least one channel is strictly darker',
  );
});

test('makeSkin builds a frozen skin and falls back to defaults', () => {
  assert.deepEqual(makeSkin(), { ...DEFAULT_SKIN });
  assert.deepEqual(makeSkin(null), { ...DEFAULT_SKIN });
  assert.deepEqual(makeSkin(undefined), { ...DEFAULT_SKIN });
  assert.deepEqual(makeSkin({}), { ...DEFAULT_SKIN });
  assert.ok(Object.isFrozen(makeSkin({})));

  assert.deepEqual(makeSkin({ name: 'Ada', color: '#FF8800' }), {
    name: 'Ada',
    color: '#ff8800',
  });
  // Partial / invalid fields fall back per-field.
  assert.deepEqual(makeSkin({ color: '#abc' }), { name: 'Snake', color: '#aabbcc' });
  assert.deepEqual(makeSkin({ name: 'Ada' }), { name: 'Ada', color: '#4ade80' });
  assert.deepEqual(makeSkin({ name: 'Ada', color: 'red' }), { name: 'Ada', color: '#4ade80' });
  assert.deepEqual(makeSkin({ name: 42, color: '#000' }), { name: 'Snake', color: '#000000' });
  // Names are normalised.
  assert.equal(makeSkin({ name: '  a   b  ' }).name, 'a b');
  assert.equal(makeSkin({ name: 'x'.repeat(30) }).name.length, NAME_MAX);
});

test('makeSkin ignores non-object inputs', () => {
  for (const bad of ['string', 42, true, () => {}]) {
    assert.deepEqual(makeSkin(bad), { ...DEFAULT_SKIN });
  }
});

test('parseSkin tolerates bad input and parses a valid skin', () => {
  assert.deepEqual(parseSkin(null), { ...DEFAULT_SKIN });
  assert.deepEqual(parseSkin(undefined), { ...DEFAULT_SKIN });
  assert.deepEqual(parseSkin('{bad'), { ...DEFAULT_SKIN });
  assert.deepEqual(parseSkin(''), { ...DEFAULT_SKIN });
  assert.deepEqual(parseSkin('"str"'), { ...DEFAULT_SKIN });
  assert.deepEqual(parseSkin('[]'), { ...DEFAULT_SKIN });
  assert.deepEqual(parseSkin('42'), { ...DEFAULT_SKIN });
  assert.deepEqual(parseSkin('null'), { ...DEFAULT_SKIN });

  const parsed = parseSkin('{"name":"Bob","color":"#00FF00"}');
  assert.deepEqual(parsed, { name: 'Bob', color: '#00ff00' });
  assert.ok(Object.isFrozen(parsed));

  // Valid JSON object with missing / bad fields still falls back per-field.
  assert.deepEqual(parseSkin('{"color":"#abc"}'), { name: 'Snake', color: '#aabbcc' });
});

test('serializeSkin round-trips through parseSkin', () => {
  const samples = [
    undefined,
    null,
    {},
    { name: 'Ada', color: '#FF8800' },
    { name: 'a   b', color: '#abc' },
    { name: 42, color: 'red' },
    { name: '🐍'.repeat(20), color: '#123456' },
  ];

  for (const sample of samples) {
    const raw = serializeSkin(sample);
    assert.equal(typeof raw, 'string');
    const data = JSON.parse(raw);
    assert.deepEqual(Object.keys(data).sort(), ['color', 'name']);
    assert.equal(data.name, normalizeName(sample && sample.name));
    assert.deepEqual(parseSkin(raw), makeSkin(sample), `round trip for ${raw}`);
  }

  assert.equal(serializeSkin(), JSON.stringify({ name: 'Snake', color: '#4ade80' }));
  assert.equal(
    serializeSkin({ name: 'Ada', color: '#FF8800' }),
    '{"name":"Ada","color":"#ff8800"}',
  );
});

test('no exported function mutates its input, and DEFAULT_SKIN is protected', () => {
  const input = { name: '  Ada   Lovelace  ', color: '#FF8800' };
  const snapshot = structuredClone(input);

  normalizeColor(input.color);
  normalizeName(input.name);
  shadeColor(input.color, 0.5);
  headColor(input.color);
  makeSkin(input);
  serializeSkin(input);
  parseSkin(serializeSkin(input));

  assert.deepEqual(input, snapshot, 'the input object is byte-for-byte untouched');

  // The shared default is frozen; the page cannot reach into it.
  assert.throws(() => {
    DEFAULT_SKIN.name = 'mutated';
  }, TypeError);
  assert.throws(() => {
    DEFAULT_SKIN.color = '#000000';
  }, TypeError);
  assert.deepEqual({ ...DEFAULT_SKIN }, { name: 'Snake', color: '#4ade80' });

  // A skin returned by makeSkin is frozen too.
  const skin = makeSkin({ name: 'Ada', color: '#00ff00' });
  assert.throws(() => {
    skin.color = '#ff0000';
  }, TypeError);
});
