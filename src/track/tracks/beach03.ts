import { arches, line, scatter } from '../scatter';
import type { ItemPlacement, PropPlacement, TrackDef } from '../TrackDef';

/**
 * Level 3 — Palmen-Insel.
 *
 * The trick that makes this one an ISLAND costs nothing: the flat world past
 * the verge apron is painted sea blue instead of ground colour, and the horizon
 * hills become other islands sitting in it. Same backdrop mesh, same single
 * draw call — only the palette changed.
 *
 * Driving-wise it is the flattest and the flowiest of the three: a long
 * beach-front straight, then one continuous sweep all the way round. Sand
 * patches where the track cuts across the dunes.
 */

const PALM_TINTS = [0xffffff, 0xf0e8d0, 0xdcd8b8, 0xfff4e0, 0xe8f0c8];
const PARASOL_TINTS = [0xffffff, 0xc8e8ff, 0xffd8c8, 0xd8ffd0, 0xfff0a8];

function beachProps(): PropPlacement[] {
  return [
    ...scatter(0xc0ffee, [
      // Beach furniture right at the verge — busy, colourful, unmistakably a
      // holiday. The parasol tints carry all the colour variety.
      {
        kinds: [
          { type: 'parasol', weight: 3, scale: [0.8, 1.3], tints: PARASOL_TINTS },
          { type: 'bush', weight: 2, scale: [0.6, 1.1], tints: [0xdcecc0, 0xc8e0a8] },
          { type: 'rock', weight: 2, scale: [0.5, 1.0], tints: [0xffeed8, 0xf0dcc0] },
          { type: 'flower', weight: 2, scale: [0.8, 1.4], tints: PARASOL_TINTS },
        ],
        count: 115,
        u: [12, 28],
      },
      // The palm belt.
      {
        kinds: [
          { type: 'palm', weight: 5, scale: [0.9, 1.8], tints: PALM_TINTS },
          { type: 'hut', weight: 1, scale: [0.9, 1.4], tints: [0xffffff, 0xffe8c0] },
        ],
        count: 110,
        u: [22, 62],
        outwardBias: 0.4,
      },
      // Inland, thinning out toward the shoreline. Nothing goes past 118 m:
      // beyond that is the apron running down into the sea.
      {
        kinds: [
          { type: 'palm', weight: 6, scale: [1.0, 2.0], tints: PALM_TINTS },
          { type: 'rock', weight: 1, scale: [1.2, 2.6], tints: [0xffeed8, 0xe8d4b8] },
        ],
        count: 105,
        u: [58, 118],
        outwardBias: 0.6,
      },
      {
        kinds: [{ type: 'balloon', scale: [0.9, 1.4], tints: [0xffffff, 0xc8f0ff] }],
        count: 5,
        u: [70, 110],
      },
    ]),

    // A little village either side of the pit straight.
    ...line('hut', [0.045, 0.062], 24, { scale: 1.25 }),
    ...line('totem', [0.16, 0.185], 15, { scale: 1.15 }),
    ...arches([0.1, 0.33, 0.55, 0.8]),
  ];
}

function itemLayout(): ItemPlacement[] {
  const out: ItemPlacement[] = [];
  for (const s of [0.28, 0.4, 0.5, 0.62, 0.74, 0.9]) {
    for (const u of [-4.2, 0, 4.2]) out.push({ kind: 'box', s, u });
  }
  out.push({ kind: 'megaStar', s: 0.36, u: -5.4 });
  out.push({ kind: 'megaStar', s: 0.7, u: 5.4 });
  return out;
}

const beach03: TrackDef = {
  id: 'beach03',
  nameDe: 'Palmen-Insel',
  emoji: '🏝️',
  blurbDe: 'Flach, schnell und rundherum Meer. Die leichteste Strecke zum Üben.',
  theme: 'beach',
  order: 3,

  centerline: [
    // Beach-front straight: six collinear points, so the interior stretch is
    // long enough for the grid, the finish line, the big ramp and its landing.
    [-190, 0, -152],
    [-120, 0, -152],
    [-50, 0, -152],
    [20, 0, -152],
    [90, 0, -152],
    [155, 0, -150],
    // One continuous sweep round the island.
    [210, 1.5, -100],
    [228, 3, -30],
    [208, 4, 40],
    [160, 4.5, 98],
    [88, 4.5, 133],
    [5, 4, 143],
    [-72, 3, 130],
    [-140, 2, 95],
    [-190, 1, 38],
    [-208, 0, -32],
    [-202, 0, -100],
  ],

  widthDefault: 17,
  widthAt: [
    { s: 0.0, width: 18 },
    { s: 0.26, width: 17 },
    { s: 0.45, width: 16 },
    { s: 0.62, width: 16 },
    { s: 0.82, width: 18 },
  ],

  bankingAt: [
    { s: 0.32, deg: 6 },
    { s: 0.55, deg: 5 },
    { s: 0.78, deg: 6 },
  ],

  surfaces: [
    // Where the track crosses the dunes.
    { s0: 0.44, s1: 0.485, type: 'sand' },
    { s0: 0.66, s1: 0.7, type: 'sand' },
    { s0: 0.175, s1: 0.195, type: 'boost' },
  ],

  startGrid: [
    { s: 0.072, u: -3.8 },
    { s: 0.072, u: 3.8 },
    { s: 0.086, u: -3.8 },
    { s: 0.086, u: 3.8 },
  ],
  finishS: 0.1,
  checkpointCount: 8,

  ramps: [
    { kind: 'static', s: 0.115, u: 0, size: [16, 4.2, 14], big: true },
    { kind: 'static', s: 0.37, u: -4.6, size: [10, 2.0, 7] },
    { kind: 'static', s: 0.58, u: 4.6, size: [10, 2.0, 7] },
    { kind: 'static', s: 0.86, u: 0, size: [12, 2.6, 9] },
    { kind: 'moving', s: 0.5, u: 0, size: [14, 3.0, 11], phase: 2.4, period: 7.8 },
  ],

  props: beachProps(),
  items: itemLayout(),

  ambient: {
    sky: 0xa8e4f4,
    ground: 0xefd7a2,
    fogColor: 0xbdeaf6,
    fogNear: 190,
    fogFar: 600,
    sunDir: [0.3, 0.9, 0.35],
    hemiIntensity: 2.6,
    roadColor: 0x565660,
    kerbA: 0x16a8e8,
    kerbB: 0xf7f7f7,
  },

  scenery: {
    // THE island trick: the flat world past the apron is the sea. Verge and
    // apron are pulled in from the defaults so the shoreline is at ~130 m and
    // the water is actually in shot, instead of a blue line on the horizon.
    groundFar: 0x1f8fc4,
    vergeWidth: 46,
    apronWidth: 76,
    mounds: 0,
    hills: 22,
    hillColor: 0x3f8f5a,
    hillColorAlt: 0x2f7a4c,
    hillHeight: [22, 54],
    hillRadius: 380,
    clouds: 18,
    cloudColor: 0xffffff,
  },
};

export default beach03;
