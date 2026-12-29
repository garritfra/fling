// Renders the screenshots and the feature graphic for Google Play from the phone captures in captures/, and copies the
// icon next to them.
// How to use it is in ../README.md, under "Google Play".
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const here = path.dirname(fileURLToPath(import.meta.url));
const url = (...parts) => pathToFileURL(path.join(here, ...parts)).href;
const metadata = path.join(here, '../../fastlane/metadata/android');
const locales = { en: 'en-US', de: 'de-DE' };

const colors = { caramel: '#9A4E15', custard: '#FFD66B', cream: '#FFF8E8', raspberry: '#F8BFC0', ink: '#2E2118' };

/** Background, color of the drip, of the headline and of the line below it. */
const themes = {
  raspberry: { background: colors.raspberry, drip: colors.caramel, title: colors.ink, text: '#5E3A2C' },
  custard: { background: colors.custard, drip: colors.caramel, title: colors.ink, text: '#5E4310' },
  cream: { background: colors.cream, drip: colors.caramel, title: colors.ink, text: '#75675A' },
  caramel: { background: colors.caramel, drip: colors.custard, title: colors.cream, text: '#FFE6A8' },
};

const screenshots = [
  {
    capture: '1-list',
    theme: 'raspberry',
    title: { en: 'Your shared shopping list', de: 'Eure gemeinsame Einkaufsliste' },
    text: { en: 'Sorted the way you walk through the shop', de: 'Sortiert nach eurem Weg durch den Laden' },
  },
  {
    capture: '2-lists',
    theme: 'custard',
    title: { en: 'Lists for everything else', de: 'Damit nichts liegen bleibt' },
    text: { en: 'To-dos and packing lists, with notes and reminders', de: 'To-dos und Packlisten mit Notizen und Erinnerungen' },
  },
  {
    capture: '3-recipes',
    theme: 'cream',
    title: { en: 'Your recipes in one place', de: 'Eure Rezepte an einem Ort' },
    text: { en: 'Write them down or import them from a link', de: 'Selbst aufgeschrieben oder per Link importiert' },
  },
  {
    capture: '4-recipe',
    theme: 'caramel',
    dark: true,
    title: { en: 'Cook for two or for ten', de: 'Ob für zwei oder für zehn' },
    text: { en: 'Pick the servings, and Pudding adjusts the amounts', de: 'Ihr wählt die Portionen, Pudding rechnet um' },
  },
  {
    capture: '5-add',
    theme: 'raspberry',
    title: { en: 'From recipe to shopping list', de: 'Vom Rezept auf die Einkaufsliste' },
    text: { en: 'Pudding leaves out what you always have at home', de: 'Was ihr immer dahabt, lässt Pudding weg' },
  },
  {
    capture: '6-cook',
    theme: 'custard',
    title: { en: 'Cook step by step', de: 'Schritt für Schritt kochen' },
    text: { en: 'The screen stays on, with the ingredients in view', de: 'Das Display bleibt an, die Zutaten stehen dabei' },
  },
  {
    capture: '7-household',
    theme: 'cream',
    title: { en: 'Invite everyone at home', de: 'Holt alle dazu' },
    text: { en: 'By link or QR code, or as a guest without the app', de: 'Per Link oder QR-Code, oder als Gast ohne App' },
  },
];

const tagline = { en: 'For everything at home', de: 'Damit zuhause alles läuft' };

const fonts = `
  @font-face { font-family: Fredoka; font-weight: 500; src: url('${url('../font/Fredoka-Medium.ttf')}'); }
  @font-face { font-family: Fredoka; font-weight: 600; src: url('${url('../font/Fredoka-SemiBold.ttf')}'); }
  * { box-sizing: border-box; margin: 0; }
  body { font-family: Fredoka, sans-serif; overflow: hidden; position: relative; }
`;

const drip = (color, width) =>
  "url('data:image/svg+xml," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 150"><path fill="${color}" d="M0 0H480V40H453Q436 40 436 57V70A28 28 0 0 1 380 70V57Q380 40 363 40H344Q327 40 327 57V106A35 35 0 0 1 257 106V57Q257 40 240 40H223Q206 40 206 57V58A24 24 0 0 1 158 58V57Q158 40 141 40H119Q102 40 102 57V84A32 32 0 0 1 38 84V57Q38 40 21 40H0Z"/></svg>`,
  ) +
  `') 0 0 / ${width}px auto repeat-x`;

/**
 * A phone with a capture as its screen, `width` px wide. The captures are 1080 × 2400 with an empty status bar, so that
 * every picture shows the same time and no notifications.
 */
function phone(language, capture, width, dark) {
  const scale = (width - 28) / 1080;
  const px = (value) => `${Math.round(value * scale * 10) / 10}px`;
  const ink = dark ? '#FFFFFF' : '#1D1B20';
  return `
    <div style="width:${width}px; padding:14px; border-radius:${Math.round(96 * scale + 14)}px; background:#1B1410;
      box-shadow: inset 0 0 0 2px rgba(255,255,255,.14), 0 ${px(70)} ${px(120)} ${px(-30)} rgba(46,33,24,.55), 0 ${px(20)} ${px(40)} rgba(46,33,24,.18);">
      <div style="position:relative; border-radius:${px(96)}; overflow:hidden; font-family: Roboto, 'Helvetica Neue', Arial, sans-serif;">
        <img src="${url('captures', language, capture + '.jpg')}" style="display:block; width:100%;">
        <div style="position:absolute; left:${px(62)}; top:${px(40)}; font-size:${px(41)}; line-height:${px(50)}; font-weight:500; color:${ink};">9:41</div>
        <div style="position:absolute; left:50%; top:${px(36)}; width:${px(58)}; height:${px(58)}; margin-left:${px(-29)}; border-radius:50%; background:#0E0A08;"></div>
        <svg viewBox="0 0 190 50" style="position:absolute; right:${px(58)}; top:${px(40)}; width:${px(190)}; height:${px(50)};" fill="${ink}">
          <path d="M33 43 4 14a41 41 0 0 1 58 0Z"/>
          <path d="M78 43h38V5Z"/>
          <rect x="136" y="6" width="24" height="38" rx="5"/><rect x="143" y="2" width="10" height="6" rx="2"/>
        </svg>
      </div>
    </div>`;
}

function screenshotPage(language, { capture, theme, dark, title, text }) {
  const { background, drip: dripColor, title: titleColor, text: textColor } = themes[theme];
  return `<!doctype html><meta charset="utf-8"><style>${fonts}
    body { width:1080px; height:1920px; background:${background}; }
    .drip { position:absolute; inset:0 0 auto 0; height:120px; background:${drip(dripColor, 360)}; }
    .glow { position:absolute; left:50%; top:560px; width:1500px; height:1500px; margin-left:-750px; border-radius:50%;
      background: radial-gradient(closest-side, rgba(255,255,255,${theme === 'caramel' ? 0.2 : 0.55}), rgba(255,255,255,0)); }
    .words { position:absolute; left:60px; right:60px; top:112px; height:290px; display:flex; flex-direction:column; justify-content:center; text-align:center; }
    h1 { font-size:78px; line-height:86px; font-weight:600; color:${titleColor}; text-wrap:balance; }
    p { margin-top:16px; font-size:37px; line-height:46px; font-weight:500; color:${textColor}; text-wrap:balance; }
    .phone { position:absolute; left:50%; top:408px; transform:translateX(-50%); }
  </style>
  <div class="glow"></div><div class="drip"></div>
  <div class="words"><h1>${title[language]}</h1><p>${text[language]}</p></div>
  <div class="phone">${phone(language, capture, 680, dark)}</div>`;
}

function featurePage(language) {
  return `<!doctype html><meta charset="utf-8"><style>${fonts}
    body { width:1024px; height:500px; background:${colors.raspberry}; }
    .drip { position:absolute; inset:0 0 auto 0; height:80px; background:${drip(colors.caramel, 256)}; }
    .glow { position:absolute; left:470px; top:-120px; width:900px; height:900px; border-radius:50%;
      background: radial-gradient(closest-side, rgba(255,255,255,.6), rgba(255,255,255,0)); }
    .logo { position:absolute; left:64px; top:178px; width:430px; }
    p { position:absolute; left:64px; top:330px; width:430px; text-align:center; font-size:34px; font-weight:500; color:${colors.ink}; }
    .phone { position:absolute; transform-origin: top left; }
  </style>
  <div class="glow"></div>
  <div class="phone" style="left:520px; top:160px; transform:rotate(-7deg);">${phone(language, '1-list', 250, false)}</div>
  <div class="phone" style="left:742px; top:104px; transform:rotate(5deg);">${phone(language, '3-recipes', 270, false)}</div>
  <div class="drip"></div>
  <img class="logo" src="${url('../logo/logo-light.svg')}">
  <p>${tagline[language]}</p>`;
}

const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });
const html = path.join(tmpdir(), 'pudding-store.html');

async function render(content, width, height, file) {
  writeFileSync(html, content);
  await page.setViewportSize({ width, height });
  await page.goto(pathToFileURL(html).href);
  await page.evaluate(() => document.fonts.ready);
  mkdirSync(path.dirname(file), { recursive: true });
  // Google Play accepts no transparency: JPEG has none, and stays small for pictures with photos.
  await page.screenshot({ path: file, type: 'jpeg', quality: 92 });
}

for (const [language, locale] of Object.entries(locales)) {
  const images = path.join(metadata, locale, 'images');
  for (const [index, screenshot] of screenshots.entries()) {
    await render(screenshotPage(language, screenshot), 1080, 1920, path.join(images, 'phoneScreenshots', `${index + 1}.jpg`));
  }
  await render(featurePage(language), 1024, 500, path.join(images, 'featureGraphic.jpg'));
  copyFileSync(path.join(here, 'icon.png'), path.join(images, 'icon.png'));
}
await browser.close();
