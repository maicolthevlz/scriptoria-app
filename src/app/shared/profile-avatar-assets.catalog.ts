export interface ProfileAvatarAsset {
  readonly id: string;
  readonly name: string;
  readonly category: string;
  readonly src: string;
  readonly aliases: readonly string[];
  readonly event?: string;
}

const ROOT = '/assets/scriptoria/profile-avatars/collage-30';

export const PROFILE_AVATAR_ASSETS: readonly ProfileAvatarAsset[] = [
  avatar('avatar-01-escritora', 'Escritora', 'anime', '01-escritora.png', ['quill', 'feather', 'icon_quill']),
  avatar('avatar-02-luma', 'Luma', 'mascota', '02-luma.png', ['inkpot', 'icon_inkpot']),
  avatar('avatar-03-folio', 'Folio', 'mascota', '03-folio.png', ['candle', 'icon_candle']),
  avatar('avatar-04-noir', 'Noir', 'comic', '04-noir.png', ['flame_i', 'icon_flame_i']),
  avatar('avatar-05-pixel-pink', 'Pixel Pink', 'gaming', '05-pixel-pink.png', ['cpu_i', 'icon_cpu_i']),
  avatar('avatar-06-blue-mood', 'Blue Mood', 'ilustracion', '06-blue-mood.png', ['radio_i', 'icon_radio_i']),
  avatar('avatar-07-viajero', 'Viajero', 'ciencia-ficcion', '07-viajero.png', ['compass_i', 'compass', 'icon_compass_i']),
  avatar('avatar-08-transeunte', 'Transeunte', 'paisaje', '08-transeunte.png', ['key', 'icon_key']),
  avatar('avatar-09-manga-girl', 'Manga Girl', 'manga', '09-manga-girl.png', ['manga_girl']),
  avatar('avatar-10-ranita', 'Ranita', 'kawaii', '10-ranita.png', ['leaf_i', 'leaf', 'icon_leaf_i']),
  avatar('avatar-11-rey-caido', 'Rey Caido', 'fantasia-oscura', '11-rey-caido.png', ['crown_i', 'crown', 'icon_crown_i']),
  avatar('avatar-12-siesta', 'Siesta', 'cozy', '12-siesta.png', ['archive_i', 'archive', 'icon_archive_i']),
  avatar('avatar-13-alquimista', 'Alquimista', 'fantasia', '13-alquimista.png', ['gem_i', 'gem', 'icon_gem_i']),
  avatar('avatar-14-ideas-infinitas', 'Ideas Infinitas', 'minimalista', '14-ideas-infinitas.png', ['orbit_i', 'orbit', 'icon_orbit_i']),
  avatar('avatar-15-floral', 'Floral', 'estetica', '15-floral.png', ['gem_dark', 'icon_gem_dark']),
  avatar('avatar-16-coffee-comics', 'Coffee Comics', 'retro', '16-coffee-comics.png', ['clock_i', 'clock', 'icon_clock_i']),
  avatar('avatar-17-samurai', 'Samurai', 'cultura', '17-samurai.png', ['target_i', 'target', 'icon_target_i']),
  avatar('avatar-18-pixel-pet', 'Pixel Pet', 'pixel-art', '18-pixel-pet.png', ['pixel_pet']),
  avatar('avatar-19-lo-fi', 'Lo-fi', 'musica', '19-lo-fi.png', ['library_i', 'library', 'icon_library_i']),
  avatar('avatar-20-sonador', 'Sonador', 'naturaleza', '20-sonador.png', ['sun_i', 'sun', 'icon_sun_i']),
  avatar('avatar-21-urbana', 'Urbana', 'urbano', '21-urbana.png', ['layers_i', 'layers', 'icon_layers_i']),
  avatar('avatar-22-libreria', 'Libreria', 'kawaii', '22-libreria.png', ['scroll_i', 'scroll-text', 'icon_scroll_i']),
  avatar('avatar-23-caballero', 'Caballero', 'epico', '23-caballero.png', ['shield_i', 'shield-check', 'icon_shield_i']),
  avatar('avatar-24-libertad', 'Libertad', 'arte', '24-libertad.png', ['star_i', 'star', 'icon_star_i']),
  avatar('avatar-25-doodle', 'Doodle', 'comic', '25-doodle.png', ['doodle']),
  avatar('avatar-26-lunar', 'Lunar', 'mistico', '26-lunar.png', ['moon', 'moon-star', 'icon_moon']),
  avatar('avatar-27-mundo-propio', 'Mundo Propio', 'fantasia', '27-mundo-propio.png', ['mundo_propio']),
  avatar('avatar-28-fragmentos', 'Fragmentos', 'conceptual', '28-fragmentos.png', ['fragmentos']),
  avatar('avatar-29-explorador', 'Explorador', 'espacial', '29-explorador.png', ['star_explorer', 'constellation', 'icon_constellation']),
  avatar('avatar-30-hechicito', 'Hechicito', 'kawaii', '30-hechicito.png', ['seed_i', 'seedling', 'icon_seed_i']),
  eventAvatar('halloween-pumpkin-witch-cat', 'Gato bruja de calabaza', 'halloween', 'pumpkin-witch-cat.png', ['halloween', 'pumpkin_cat']),
  eventAvatar('halloween-ghost-quill', 'Pluma fantasma', 'halloween', 'ghost-quill.png', ['ghost_quill']),
  eventAvatar('halloween-moonlit-mask', 'Mascara lunar', 'halloween', 'moonlit-mask.png', ['moonlit_mask']),
  eventAvatar('halloween-bat-librarian', 'Bibliotecario murcielago', 'halloween', 'bat-librarian.png', ['bat_librarian']),
  eventAvatar('halloween-autumn-witch', 'Bruja de otoño', 'halloween', 'autumn-witch.png', ['autumn_witch']),
  eventAvatar('halloween-ink-poet', 'Poeta de tinta', 'halloween', 'ink-poet.png', ['ink_poet']),
  eventAvatar('halloween-candle-familiar', 'Familiar de vela', 'halloween', 'candle-familiar.png', ['candle_familiar']),
  eventAvatar('halloween-pumpkin-scholar', 'Erudito calabaza', 'halloween', 'pumpkin-scholar.png', ['pumpkin_scholar']),
];

const BY_ALIAS = new Map<string, ProfileAvatarAsset>(
  PROFILE_AVATAR_ASSETS.flatMap(asset =>
    [asset.id, asset.name, ...asset.aliases].map(alias => [normalize(alias), asset] as const),
  ),
);

export function profileAvatarAssetForReward(
  token: string | null | undefined,
  key = '',
  name = '',
): ProfileAvatarAsset | null {
  const candidates = [token, key, name].filter((value): value is string => Boolean(value?.trim()));
  for (const candidate of candidates) {
    const exact = BY_ALIAS.get(normalize(candidate));
    if (exact) return exact;
  }
  for (const candidate of candidates) {
    const normalized = `_${normalize(candidate)}_`;
    const partial = PROFILE_AVATAR_ASSETS.find(asset =>
      [asset.id, asset.name, ...asset.aliases].some(alias => normalized.includes(`_${normalize(alias)}_`)),
    );
    if (partial) return partial;
  }
  return null;
}

interface AvatarRewardReference {
  readonly id: string;
  readonly key: string;
  readonly kind: string;
  readonly name: string;
  readonly config: Record<string, unknown>;
}

/** One portrait per card; use the actual acquired/equipped reward ID, never
 * invent ownership of its canonical sibling. Legacy receipts stay usable. */
export function canonicalAvatarRewards<T extends AvatarRewardReference>(
  rewards: readonly T[],
  ownedIds: ReadonlySet<string> = new Set(),
  equippedId: string | null = null,
): T[] {
  const groups = new Map<string, T[]>();
  for (const reward of rewards) {
    const token = typeof reward.config['token'] === 'string' ? reward.config['token'] : '';
    const asset = reward.kind === 'ICON' ? profileAvatarAssetForReward(token, reward.key, reward.name) : null;
    const key = asset ? `avatar:${asset.id}` : `reward:${reward.id}`;
    groups.set(key, [...(groups.get(key) ?? []), reward]);
  }
  return [...groups.values()].map(group =>
    group.find(reward => reward.id === equippedId && ownedIds.has(reward.id))
    ?? group.find(reward => ownedIds.has(reward.id) && !reward.config['avatarAliasOf'])
    ?? group.find(reward => ownedIds.has(reward.id))
    ?? group.find(reward => !reward.config['avatarAliasOf'])
    ?? group[0],
  );
}

function avatar(
  id: string,
  name: string,
  category: string,
  fileName: string,
  aliases: readonly string[],
): ProfileAvatarAsset {
  return { id, name, category, src: `${ROOT}/${fileName}`, aliases };
}

function eventAvatar(
  id: string,
  name: string,
  category: string,
  fileName: string,
  aliases: readonly string[],
): ProfileAvatarAsset {
  return { id, name, category, src: `/assets/scriptoria/halloween/avatars/${fileName}`, aliases, event: 'HALLOWEEN' };
}

function normalize(value: string): string {
  return value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
}
