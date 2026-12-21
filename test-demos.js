'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { CATALOG } = require('./core.js');
const cues = require('./form-cues.js');

const names = Object.keys(CATALOG).sort();
const filename = name => name.toLowerCase().replace(/'/g, '').replace(/[^a-z0-9]+/g, '-') + '.mp4';
const filenames = names.map(filename).sort();
const directory = path.join(__dirname, 'demos');
const maxBytes = 250000;

assert.deepEqual(Object.keys(cues).sort(), names, 'Form cues must match the exercise catalog');
assert.equal(new Set(filenames).size, names.length, 'Each exercise must have a unique filename');
for (const name of names) {
  assert.ok(Array.isArray(cues[name]) && cues[name].length === 3, name + ' needs three cues');
  for (const cue of cues[name]) {
    assert.ok(typeof cue === 'string' && /^[^\r\n]{1,100}$/.test(cue.trim()), name + ' has an empty, long, or multiline cue');
  }
  assert.equal(new Set(cues[name].map(cue => cue.trim().replace(/\s+/g, ' ').toLowerCase())).size, 3, name + ' repeats a cue');
}

function inspect(file) {
  const location = path.join(directory, file);
  const size = fs.statSync(location).size;
  assert.ok(size > 0 && size <= maxBytes, file + ' must be within 250 KB');
  const bytes = fs.readFileSync(location);
  const boxes = new Map();
  for (let start = 0; start < bytes.length;) {
    assert.ok(start + 8 <= bytes.length, file + ' has a truncated MP4 header');
    const length = bytes.readUInt32BE(start);
    const type = bytes.toString('ascii', start + 4, start + 8);
    const header = length === 1 ? 16 : 8;
    assert.ok(start + header <= bytes.length, file + ' has a truncated ' + type + ' header');
    const boxSize = length === 1 ? Number(bytes.readBigUInt64BE(start + 8)) : length || bytes.length - start;
    const end = start + boxSize;
    assert.ok(boxSize >= header && end <= bytes.length, file + ' has an invalid ' + type + ' size');
    if (!boxes.has(type)) boxes.set(type, { start, end, header });
    start = end;
  }
  for (const type of ['ftyp', 'moov', 'mdat']) assert.ok(boxes.has(type), file + ' is missing ' + type);
  const moov = boxes.get('moov');
  assert.ok(moov.start < boxes.get('mdat').start, file + ' needs its moov box before mdat for streaming');
  assert.ok(bytes.subarray(moov.start + moov.header, moov.end).includes('avc1'), file + ' is missing the H.264 marker');
}

const actual = fs.readdirSync(directory).sort();
const missing = filenames.filter(file => !actual.includes(file));
const unknown = actual.filter(file => !filenames.includes(file));
assert.equal(unknown.length, 0, 'Unknown demo files: ' + unknown.join(', '));
for (const file of actual) inspect(file);
assert.equal(missing.length, 0, 'Missing demo files: ' + missing.join(', '));

console.log('Verified three cues and a streaming H.264 demo for each of ' + names.length + ' exercises.');
