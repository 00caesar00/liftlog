// Offline asset build. Never import the rendering libraries from the PWA.
'use strict';
const { chromium } = require('playwright-core');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { pipeline } = require('node:stream/promises');
const { once } = require('node:events');
const { CATALOG } = require('../core');

// Stable motion IDs used in motions.js. Catalog order may change independently.
const motions = [
  'Barbell Bench Press', // 0
  'Incline Barbell Bench', // 1
  'Incline Dumbbell Press', // 2
  'Flat Dumbbell Press', // 3
  'Machine Chest Press', // 4
  'Cable Fly', // 5
  'Pec Deck', // 6
  'Overhead Press', // 7
  'Seated Dumbbell Press', // 8
  'Machine Shoulder Press', // 9
  'Lateral Raise', // 10
  'Cable Lateral Raise', // 11
  'Rear Delt Fly', // 12
  'Triceps Pushdown', // 13
  'Overhead Cable Extension', // 14
  'Skullcrusher', // 15
  'Dip', // 16
  'Smith Machine Bench Press', // 17
  'Smith Machine Incline Press', // 18
  'Smith Machine Overhead Press', // 19
  'Arnold Press', // 20
  'Machine Lateral Raise', // 21
  'Cable Rear Delt Fly', // 22
  'Overhead Dumbbell Extension', // 23
  'Pull-Up', // 24
  'Assisted Pull-Up', // 25
  'Chin-Up', // 26
  'Lat Pulldown', // 27
  'Chest-Supported Row', // 28
  'Barbell Row', // 29
  'Seated Cable Row', // 30
  'Single-Arm Dumbbell Row', // 31
  'Face Pull', // 32
  'Barbell Curl', // 33
  'Incline Dumbbell Curl', // 34
  'Hammer Curl', // 35
  'Cable Curl', // 36
  'Shrug', // 37
  'Neutral-Grip Lat Pulldown', // 38
  'Machine Row', // 39
  'T-Bar Row', // 40
  'Dumbbell Curl', // 41
  'Preacher Curl', // 42
  'Back Squat', // 43
  'Front Squat', // 44
  'Smith Machine Squat', // 45
  'Hack Squat', // 46
  'Leg Press', // 47
  'Bulgarian Split Squat', // 48
  'Walking Lunge', // 49
  'Goblet Squat', // 50
  'Reverse Lunge', // 51
  'Step-Up', // 52
  'Single-Leg Press', // 53
  'Leg Extension', // 54
  'Romanian Deadlift', // 55
  'Dumbbell Romanian Deadlift', // 56
  'Conventional Deadlift', // 57
  'Trap Bar Deadlift', // 58
  'Seated Leg Curl', // 59
  'Lying Leg Curl', // 60
  'Hip Thrust', // 61
  'Machine Hip Thrust', // 62
  'Cable Pull-Through', // 63
  'Hip Abduction', // 64
  'Hip Adduction', // 65
  'Back Extension', // 66
  'Standing Calf Raise', // 67
  'Seated Calf Raise', // 68
  'Leg Press Calf Raise', // 69
  'Hanging Leg Raise', // 70
  'Cable Crunch', // 71
  'Machine Crunch', // 72
  'Ab Wheel', // 73
  'Plank', // 74
  "Captain's Chair Knee Raise", // 75
  'Decline Crunch', // 76
  'Pallof Press', // 77
  'Box Jump', // 78
  'Broad Jump', // 79
  'Medicine Ball Slam', // 80
];
const slug = (name) =>
  name
    .toLowerCase()
    .replace(/'/g, '')
    .replace(/[^a-z0-9]+/g, '-');

async function* frames(page, id) {
  const count = motions[id] === 'Box Jump' ? 80 : 64;
  for (let frame = 0; frame < count; frame++) {
    const jpeg = await page.evaluate(
      ([i, t]) => {
        pose(i, t);
        return renderer.domElement.toDataURL('image/jpeg', 0.94).split(',')[1];
      },
      [id, frame / (count - 1)],
    );
    yield Buffer.from(jpeg, 'base64');
  }
}

async function build(directory, ...selection) {
  if (!directory) throw new Error('Pass a new output directory and optional quoted movement names.');
  const names = selection.length ? selection : Object.keys(CATALOG);
  for (const name of names) {
    if (!Object.hasOwn(CATALOG, name) || !motions.includes(name)) throw new Error('Unknown motion: ' + name);
  }
  fs.mkdirSync(directory);
  const browser = await chromium.launch({
    ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }),
    args: ['--use-angle=swiftshader'],
    headless: true,
  });
  try {
    const page = await browser.newPage();
    await page.addScriptTag({ path: path.join(path.dirname(require.resolve('three')), 'three.min.js') });
    await page.addScriptTag({ path: path.join(__dirname, 'motions.js') });
    for (const name of names) {
      const file = path.join(directory, slug(name) + '.mp4');
      const encoder = spawn(
        process.env.FFMPEG || 'ffmpeg',
        [
          '-loglevel',
          'error',
          '-n',
          '-f',
          'image2pipe',
          '-framerate',
          '20',
          '-vcodec',
          'mjpeg',
          '-i',
          '-',
          '-vf',
          'scale=480:320:flags=lanczos',
          '-c:v',
          'libx264',
          '-threads',
          '3',
          '-crf',
          '21',
          '-preset',
          'fast',
          '-pix_fmt',
          'yuv420p',
          '-movflags',
          '+faststart',
          '-an',
          file,
        ],
        { stdio: ['pipe', 'ignore', 'inherit'] },
      );
      const [[code]] = await Promise.all([
        once(encoder, 'close'),
        pipeline(frames(page, motions.indexOf(name)), encoder.stdin),
      ]);
      if (code !== 0) throw new Error('Encoding failed for ' + name);
      console.log(name, fs.statSync(file).size);
    }
  } finally {
    await browser.close();
  }
}
build(...process.argv.slice(2)).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
