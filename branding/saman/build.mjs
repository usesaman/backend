import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
const sharp = createRequire('F:/Code/work/package.json')('sharp');

const out = 'F:/Code/work/branding/saman';
mkdirSync(out, { recursive: true });

const C = {
  from: '#0B6B53',
  to: '#14996F',
  ink: '#10231D',
  white: '#FFFFFF',
  mint: '#4FD1A5',
};

// The mark: the umbrella crown of the saman (rain) tree over a trunk that forks into three.
// The mark: two equal halves that share the middle bar and make an S ("saman" is Icelandic for together).
const mark = (top, bottom, shared) => {
  const p = (d, c) =>
    `<path d="${d}" fill="none" stroke="${c}" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>`;
  return (
    p('M44 17H26A7.500 7.500 0 0 0 26 32H38', top) +
    p('M20 47H38A7.500 7.500 0 0 0 38 32H26', bottom) +
    p('M26 32H38', shared)
  );
};

const grad = `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${C.from}"/><stop offset="1" stop-color="${C.to}"/></linearGradient></defs>`;

const svg = (w, h, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="saman">\n  ${body}\n</svg>\n`;

const tile = `${grad}<rect width="64" height="64" rx="14" fill="url(#g)"/>\n  ${mark(C.white, C.mint, '#C4F1DF')}`;

// Wordmark: own monoline lettering (x-height 40, stroke 8), so no font licence applies.
const S =
  'M26 5C23 1.7 18.800 0 14 0C6.500 0 1.500 4 1.500 10C1.500 16 6.500 18 14 20C22 22 27 24.500 27 30C27 36 21.500 40 14 40C8.500 40 3.800 38.200 1 35';
const A = 'M40 20A20 20 0 1 1 0 20A20 20 0 1 1 40 20M40 0V40';
const M = 'M0 40V0M0 15A15 15 0 0 1 30 15V40M30 15A15 15 0 0 1 60 15V40';
const N = 'M0 40V0M0 17A17 17 0 0 1 34 17V40';
const letters = [
  [S, 0],
  [A, 41],
  [M, 101],
  [A, 177],
  [N, 237],
];
const WORD_W = 271;
const word = (c) =>
  `<g fill="none" stroke="${c}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round">` +
  letters
    .map(([d, x]) => `<path transform="translate(${x} 0)" d="${d}"/>`)
    .join('') +
  `</g>`;

const k = 0.68;
const lockW = Math.ceil(83 + (WORD_W + 4) * k + 4);
const lockup = (c) =>
  svg(
    lockW,
    64,
    `${tile}\n  <g transform="translate(83 ${32 - 20 * k}) scale(${k})">${word(c)}</g>`,
  );

const files = {
  'saman-icon.svg': svg(64, 64, tile),
  'saman-mark.svg': svg(64, 64, mark(C.from, C.mint, C.to)),
  'saman-logo.svg': lockup(C.ink),
  'saman-logo-dark.svg': lockup(C.white),
};
for (const [n, s] of Object.entries(files)) writeFileSync(`${out}/${n}`, s);

const png = (s, size) =>
  sharp(Buffer.from(s), { density: (72 * size) / 64 })
    .resize(size, size)
    .png()
    .toBuffer();

// GitHub crops the avatar itself: full-bleed square with the mark inside a margin.
const avatar = svg(
  64,
  64,
  `${grad}<rect width="64" height="64" fill="url(#g)"/>\n  <g transform="translate(32 32) scale(.95) translate(-32 -32)">${mark(C.white, C.mint, '#C4F1DF')}</g>`,
);
writeFileSync(`${out}/saman-github-avatar.png`, await png(avatar, 1024));
for (const s of [16, 32, 180])
  writeFileSync(
    `${out}/favicon-${s}.png`,
    await png(files['saman-icon.svg'], s),
  );

// Contact sheet
const uri = (b) => `data:image/png;base64,${b.toString('base64')}`;
const wide = async (s, w) =>
  sharp(Buffer.from(s), { density: (72 * w) / lockW })
    .resize({ width: w })
    .png()
    .toBuffer();
const img = (b, x, y, w, h, extra = '') =>
  `<image href="${uri(b)}" x="${x}" y="${y}" width="${w}" height="${h}" ${extra}/>`;
const LW = 440,
  LH = (64 * LW) / lockW;
let body = `<rect width="1100" height="640" fill="#F4F6F5"/>
<rect x="30" y="30" width="510" height="190" rx="16" fill="#fff"/>
<rect x="560" y="30" width="510" height="190" rx="16" fill="#101214"/>`;
body += img(
  await wide(files['saman-logo.svg'], LW * 2),
  65,
  125 - LH / 2,
  LW,
  LH,
);
body += img(
  await wide(files['saman-logo-dark.svg'], LW * 2),
  595,
  125 - LH / 2,
  LW,
  LH,
);
body += img(await png(files['saman-icon.svg'], 256), 40, 260, 256, 256);
body += img(await png(files['saman-icon.svg'], 64), 330, 260, 64, 64);
body += img(await png(files['saman-icon.svg'], 32), 420, 276, 32, 32);
body += img(await png(files['saman-icon.svg'], 16), 480, 284, 16, 16);
body += img(await png(files['saman-mark.svg'], 160), 340, 360, 160, 160);
const av = await png(avatar, 220);
body += `<clipPath id="c"><circle cx="690" cy="370" r="110"/></clipPath><clipPath id="r"><rect x="830" y="260" width="220" height="220" rx="30"/></clipPath>`;
body +=
  img(av, 580, 260, 220, 220, 'clip-path="url(#c)"') +
  img(av, 830, 260, 220, 220, 'clip-path="url(#r)"');
await sharp(Buffer.from(svg(1100, 560, body)))
  .png()
  .toFile(`${out}/uebersicht.png`);
console.log('ok', lockW);
