export interface FontCosmetic {
  readonly token: FontCosmeticToken;
  readonly name: string;
  readonly family: string;
  readonly stack: string;
  readonly preview: string;
  readonly sample: string;
  readonly weights: readonly number[];
}

export type FontCosmeticToken =
  | 'manrope'
  | 'inter'
  | 'source_sans_3'
  | 'ibm_plex_sans'
  | 'space_grotesk'
  | 'nunito_sans'
  | 'lora'
  | 'libre_baskerville'
  | 'cormorant_garamond'
  | 'merriweather'
  | 'atkinson_hyperlegible'
  | 'literata'
  | 'source_serif_4'
  | 'cinzel'
  | 'marcellus_sc'
  | 'forum'
  | 'spectral';

const SANS_FALLBACK = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif';
const SERIF_FALLBACK = 'Georgia, "Times New Roman", serif';

/**
 * The typography rewards are deliberately data, not scattered font strings.
 * `stack` drives both the root typography roles and the Vault's live sample.
 * Every supplied family is SIL Open Font License 1.1 and is shipped locally.
 */
export const FONT_COSMETICS: readonly FontCosmetic[] = [
  font('manrope', 'Manrope', 'Manrope Variable', "'Manrope Variable', 'Manrope', " + SANS_FALLBACK, 'Clara, precisa y serena.', 'Historias que aun no existen', [400, 500, 600, 700]),
  font('inter', 'Inter', 'Inter Variable', "'Inter Variable', 'Inter', " + SANS_FALLBACK, 'Nitidez contemporanea para cada vista.', 'Historias que aun no existen', [400, 500, 600, 700]),
  font('source_sans_3', 'Source Sans 3', 'Source Sans 3 Variable', "'Source Sans 3 Variable', 'Source Sans 3', " + SANS_FALLBACK, 'Abierta y comoda para trabajar.', 'Historias que aun no existen', [400, 500, 600, 700]),
  font('ibm_plex_sans', 'IBM Plex Sans', 'IBM Plex Sans Variable', "'IBM Plex Sans Variable', 'IBM Plex Sans', " + SANS_FALLBACK, 'Ritmo tecnico con calidez humana.', 'Historias que aun no existen', [400, 500, 600, 700]),
  font('space_grotesk', 'Space Grotesk', 'Space Grotesk Variable', "'Space Grotesk Variable', 'Space Grotesk', " + SANS_FALLBACK, 'Geometria editorial para ideas nuevas.', 'Historias que aun no existen', [400, 500, 600, 700]),
  font('nunito_sans', 'Nunito Sans', 'Nunito Sans Variable', "'Nunito Sans Variable', 'Nunito Sans', " + SANS_FALLBACK, 'Suave, legible y cercana.', 'Historias que aun no existen', [400, 500, 600, 700]),
  font('lora', 'Lora', 'Lora Variable', "'Lora Variable', 'Lora', " + SERIF_FALLBACK, 'Una voz literaria para largas lecturas.', 'Historias que aun no existen', [400, 500, 600, 700]),
  font('libre_baskerville', 'Libre Baskerville', 'Libre Baskerville', "'Libre Baskerville', " + SERIF_FALLBACK, 'Serif clasica con presencia sobria.', 'Historias que aun no existen', [400, 700]),
  font('cormorant_garamond', 'Cormorant Garamond', 'Cormorant Garamond Variable', "'Cormorant Garamond Variable', 'Cormorant Garamond', " + SERIF_FALLBACK, 'Elegancia narrativa sin exceso.', 'Historias que aun no existen', [400, 500, 600, 700]),
  font('merriweather', 'Merriweather', 'Merriweather Variable', "'Merriweather Variable', 'Merriweather', " + SERIF_FALLBACK, 'Robusta y comoda en pantalla.', 'Historias que aun no existen', [400, 500, 600, 700]),
  font('atkinson_hyperlegible', 'Atkinson Hyperlegible', 'Atkinson Hyperlegible', "'Atkinson Hyperlegible', " + SANS_FALLBACK, 'Diseñada para una lectura cómoda y distinguible.', 'Cada palabra merece un espacio claro', [400, 700]),
  font('literata', 'Literata', 'Literata Variable', "'Literata Variable', 'Literata', " + SERIF_FALLBACK, 'Serif editorial pensada para leer durante más tiempo.', 'Cada palabra merece un espacio claro', [300, 400, 500, 600, 700]),
  font('source_serif_4', 'Source Serif 4', 'Source Serif 4', "'Source Serif 4', " + SERIF_FALLBACK, 'Serif equilibrada para lectura editorial y textos extensos.', 'Un mundo entero cabe entre dos páginas', [400, 600, 700]),
  font('cinzel', 'Cinzel', 'Cinzel', "'Cinzel', " + SERIF_FALLBACK, 'Inscripción monumental para temas épicos y legendarios.', 'El códice despierta bajo la luz de la aurora', [400, 500, 600, 700, 800]),
  font('marcellus_sc', 'Marcellus SC', 'Marcellus SC', "'Marcellus SC', " + SERIF_FALLBACK, 'Mayúsculas clásicas con una voz ceremonial y sagrada.', 'EL ARCHIVO GUARDA CADA JURAMENTO', [400]),
  font('forum', 'Forum', 'Forum', "'Forum', " + SERIF_FALLBACK, 'Clásica y luminosa para títulos con presencia.', 'El templo de las palabras', [400]),
  font('spectral', 'Spectral', 'Spectral', "'Spectral', " + SERIF_FALLBACK, 'Editorial, legible y solemne para sesiones largas.', 'Cada capítulo deja una constelación', [400, 500, 600, 700]),
];

const BY_TOKEN = new Map(FONT_COSMETICS.map(cosmetic => [cosmetic.token, cosmetic] as const));
const LEGACY_FONT_ALIASES: Readonly<Record<string, FontCosmeticToken>> = {
  classic: 'manrope',
  cinzel: 'cinzel',
  mono: 'ibm_plex_sans',
  crimson: 'lora',
  ubuntu_mono: 'ibm_plex_sans',
};
const loads = new Map<FontCosmeticToken, Promise<void>>();

export function fontCosmeticForToken(token: string | null | undefined): FontCosmetic | null {
  const resolved = token ? LEGACY_FONT_ALIASES[token] ?? token : null;
  return resolved ? BY_TOKEN.get(resolved as FontCosmeticToken) ?? null : null;
}

/**
 * The WOFF2 faces live in public assets and their declarations are attached
 * only after a family is equipped or previewed. The browser then fetches the
 * local file only when it paints text in that family.
 */
export function loadFontCosmetic(token: string | null | undefined): Promise<void> {
  const cosmetic = fontCosmeticForToken(token);
  if (!cosmetic || cosmetic.token === 'manrope') return Promise.resolve();

  const existing = loads.get(cosmetic.token);
  if (existing) return existing;

  const load = registerLocalFaces(cosmetic).then(async () => {
    if (typeof document === 'undefined' || !('fonts' in document)) return;
    await Promise.all(cosmetic.weights.map(weight => document.fonts.load(`${weight} 1rem \"${cosmetic.family}\"`)));
  }).catch(() => {
    // The stack already contains resilient system fallbacks. Cosmetic loading
    // must never block navigation or leave text invisible.
  });
  loads.set(cosmetic.token, load);
  return load;
}

export function preloadFontCosmetics(): Promise<void> {
  return Promise.all(FONT_COSMETICS.map(cosmetic => loadFontCosmetic(cosmetic.token))).then(() => undefined);
}

const FONT_ASSET_ROOT = '/assets/scriptoria/fonts';
const LOCAL_FONT_FACES: Readonly<Record<Exclude<FontCosmeticToken, 'manrope'>, readonly LocalFontFace[]>> = {
  inter: [variableFace('inter-latin-wght-normal.woff2')],
  source_sans_3: [variableFace('source-sans-3-latin-wght-normal.woff2')],
  ibm_plex_sans: [variableFace('ibm-plex-sans-latin-wght-normal.woff2')],
  space_grotesk: [variableFace('space-grotesk-latin-wght-normal.woff2')],
  nunito_sans: [variableFace('nunito-sans-latin-wght-normal.woff2')],
  lora: [variableFace('lora-latin-wght-normal.woff2')],
  libre_baskerville: [
    { file: 'libre-baskerville-latin-400-normal.woff2', weight: '400' },
    { file: 'libre-baskerville-latin-700-normal.woff2', weight: '700' },
  ],
  cormorant_garamond: [variableFace('cormorant-garamond-latin-wght-normal.woff2')],
  merriweather: [variableFace('merriweather-latin-wght-normal.woff2')],
  atkinson_hyperlegible: [
    { file: 'atkinson-hyperlegible-latin-400-normal.woff2', weight: '400' },
    { file: 'atkinson-hyperlegible-latin-700-normal.woff2', weight: '700' },
  ],
  literata: [variableFace('literata-latin-wght-normal.woff2')],
  source_serif_4: [
    { file: 'source-serif-4-latin-400-normal.woff2', weight: '400' },
    { file: 'source-serif-4-latin-600-normal.woff2', weight: '600' },
    { file: 'source-serif-4-latin-700-normal.woff2', weight: '700' },
  ],
  cinzel: [variableFace('cinzel-latin-wght-normal.woff2')],
  marcellus_sc: [{ file: 'marcellus-sc-latin-400-normal.woff2', weight: '400' }],
  forum: [{ file: 'forum-latin-400-normal.woff2', weight: '400' }],
  spectral: [
    { file: 'spectral-latin-400-normal.woff2', weight: '400' },
    { file: 'spectral-latin-500-normal.woff2', weight: '500' },
    { file: 'spectral-latin-600-normal.woff2', weight: '600' },
    { file: 'spectral-latin-700-normal.woff2', weight: '700' },
  ],
};

function registerLocalFaces(cosmetic: FontCosmetic): Promise<void> {
  if (typeof document === 'undefined') return Promise.resolve();

  const elementId = `scr-font-cosmetic-${cosmetic.token}`;
  if (document.getElementById(elementId)) return Promise.resolve();

  const style = document.createElement('style');
  style.id = elementId;
  style.textContent = LOCAL_FONT_FACES[cosmetic.token as Exclude<FontCosmeticToken, 'manrope'>]
    .map(face => [
      '@font-face {',
      `font-family: \"${cosmetic.family}\";`,
      `font-style: normal; font-weight: ${face.weight};`,
      `font-display: swap; src: url(\"${FONT_ASSET_ROOT}/${face.file}\") format(\"woff2\");`,
      '}',
    ].join(''))
    .join('');
  document.head.append(style);
  return Promise.resolve();
}

function variableFace(file: string): LocalFontFace {
  return { file, weight: '200 900' };
}

function font(
  token: FontCosmeticToken,
  name: string,
  family: string,
  stack: string,
  preview: string,
  sample: string,
  weights: readonly number[],
): FontCosmetic {
  return { token, name, family, stack, preview, sample, weights };
}

interface LocalFontFace {
  readonly file: string;
  readonly weight: string;
}
