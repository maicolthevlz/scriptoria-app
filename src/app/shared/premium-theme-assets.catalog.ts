/**
 * Recursos visuales de la colección Premium de autor.
 *
 * Este catálogo es deliberadamente declarativo: el motor de temas no conoce
 * rutas dispersas ni intenta descargar un recurso que no está publicado. Las
 * entregas gráficas pueden añadirse dejando los archivos en las rutas
 * declaradas y cambiando `available` a true; mientras tanto la interfaz usa
 * la composición CSS y el icono Lucide funcional como fallback.
 */

export const PREMIUM_THEME_TOKENS = [
  'aurora_vellum',
  'eclipse_codex',
  'metropolis_nocturne',
  'archivo_viviente',
] as const;

export type PremiumThemeToken = (typeof PREMIUM_THEME_TOKENS)[number];

export const PREMIUM_NAV_ICON_KEYS = [
  'home',
  'projects',
  'collections',
  'writer',
  'progress',
  'goals',
  'achievements',
  'stats',
  'collection',
  'mascots',
] as const;

export type PremiumNavIconKey = (typeof PREMIUM_NAV_ICON_KEYS)[number];

export interface PremiumThemeAssetBundle {
  readonly token: PremiumThemeToken;
  readonly wallpaper: {
    readonly src: string;
    readonly mobileSrc: string;
    readonly available: boolean;
    readonly alt: string;
  };
  readonly icons: {
    readonly id: string;
    readonly available: boolean;
    readonly sources: Readonly<Record<PremiumNavIconKey, string>>;
  };
  /** `missing` is explicit so QA can distinguish fallback from a real asset. */
  readonly status: 'ready' | 'missing';
}

const iconSources = (token: PremiumThemeToken): Readonly<Record<PremiumNavIconKey, string>> => {
  const names: readonly PremiumNavIconKey[] = PREMIUM_NAV_ICON_KEYS;
  return Object.fromEntries(names.map(name => [
    name,
    `/assets/scriptoria/themes/premium/${token}/icons/${name}.png`,
  ])) as Record<PremiumNavIconKey, string>;
};

function bundle(token: PremiumThemeToken, label: string): PremiumThemeAssetBundle {
  return {
    token,
    wallpaper: {
      src: `/assets/scriptoria/themes/premium/${token}/wallpaper.webp`,
      mobileSrc: `/assets/scriptoria/themes/premium/${token}/wallpaper-mobile.webp`,
      available: true,
      alt: `${label}: wallpaper Premium de Scriptoria`,
    },
    icons: {
      id: `${token}-navigation-v1`,
      available: true,
      sources: iconSources(token),
    },
    status: 'ready',
  };
}

export const PREMIUM_THEME_ASSETS: Readonly<Record<PremiumThemeToken, PremiumThemeAssetBundle>> = {
  aurora_vellum: bundle('aurora_vellum', 'Aurora Vellum'),
  eclipse_codex: bundle('eclipse_codex', 'Códice del Eclipse'),
  metropolis_nocturne: bundle('metropolis_nocturne', 'Metrópolis Nocturna'),
  archivo_viviente: bundle('archivo_viviente', 'Archivo Viviente'),
};

export function premiumThemeAssetFor(token: string | null | undefined): PremiumThemeAssetBundle | null {
  if (!token || !Object.prototype.hasOwnProperty.call(PREMIUM_THEME_ASSETS, token)) return null;
  return PREMIUM_THEME_ASSETS[token as PremiumThemeToken];
}

export function premiumThemeIconSource(
  token: string | null | undefined,
  key: PremiumNavIconKey,
): string | null {
  const assets = premiumThemeAssetFor(token);
  return assets?.icons.available ? assets.icons.sources[key] ?? null : null;
}
