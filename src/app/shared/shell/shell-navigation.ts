import {uiText} from '../i18n/ui-locale';
import {systemModuleDisplayName} from '../i18n/system-copy';
/**
 * Navigation model for the Scriptoria application shell.
 *
 * Two disjoint groups, deliberately never interleaved (spec §13):
 *  - GLOBAL destinations belong to the account and are always reachable.
 *  - PROJECT destinations only exist while a project is open, and only for
 *    the modules that project actually enabled.
 */

export interface ShellDestination {
  /** Stable key used for active-state matching. */
  readonly key: string;
  readonly label: string;
  readonly icon: string;
  readonly route: readonly string[];
  readonly queryParams?: Readonly<Record<string, string>>;
  /** Rendered on the mobile tab bar as well as the desktop sidebar. */
  readonly exact?: boolean;
}

export interface ShellGroup {
  readonly key: string;
  readonly label: string | null;
  readonly items: readonly ShellDestination[];
}

/* ── Global ───────────────────────────────────────────────────────── */

export const TINTA_STORE_DESTINATION: ShellDestination = { key: 'store', get label(){return uiText("Tienda");}, icon: 'scr-shop', route: ['/recompensas'], queryParams: { vista: 'tienda' } };

export const GLOBAL_DESTINATIONS: readonly ShellGroup[] = [
  {
    key: 'work',
    label: null,
    items: [
      { key: 'home', get label(){return uiText("Inicio");}, icon: 'home', route: ['/home'], exact: true },
      { key: 'projects', get label(){return uiText("Proyectos");}, icon: 'scr-project', route: ['/projects'], exact: true },
      { key: 'collections', get label(){return uiText("Colecciones");}, icon: 'folder', route: ['/colecciones'], exact: true },
      { key: 'writer', get label(){return uiText("Escritor Mode");}, icon: 'pen-tool', route: ['/escribir'], exact: true },
    ],
  },
  {
    key: 'journey',
    get label(){return uiText("Tu trayectoria");},
    items: [
      { key: 'gamification', get label(){return uiText("Progreso");}, icon: 'trending-up', route: ['/gamification'], exact: true },
      { key: 'goals', get label(){return uiText("Metas");}, icon: 'target', route: ['/gamification/goals'] },
      { key: 'achievements', get label(){return uiText("Logros");}, icon: 'scr-achievement', route: ['/gamification/achievements'] },
      { key: 'stats', get label(){return uiText("Estadísticas");}, icon: 'chart', route: ['/gamification/stats'] },
      { key: 'rewards', get label(){return uiText("Colección");}, icon: 'scr-reward', route: ['/recompensas'] },
      TINTA_STORE_DESTINATION,
      { key: 'mascots', get label(){return uiText("Luma y Folio");}, icon: 'sparkles', route: ['/mascotas'] },
    ],
  },
];

/* ── Mobile tab bar — 5 items, per the mobile reference ───────────── */

export const MOBILE_TABS: readonly ShellDestination[] = [
  { key: 'home', get label(){return uiText("Inicio");}, icon: 'home', route: ['/home'], exact: true },
  { key: 'projects', get label(){return uiText("Biblioteca");}, icon: 'scr-project', route: ['/projects'], exact: true },
  { key: 'writer', get label(){return uiText("Escribir");}, icon: 'feather', route: ['/escribir'], exact: true },
  { key: 'gamification', get label(){return uiText("Progreso");}, icon: 'trending-up', route: ['/gamification'], exact: true },
  { key: 'profile', get label(){return uiText("Perfil");}, icon: 'user', route: ['/profile'], exact: true },
];

/* ── Project ──────────────────────────────────────────────────────── */

/**
 * Destinations that exist for every project regardless of which modules
 * were enabled. Module-backed destinations are appended by the sidebar from
 * live `project_modules` rows so the nav never advertises a module the
 * project does not have.
 */
export const PROJECT_CORE_DESTINATIONS: readonly ShellDestination[] = [
  { key: 'project', get label(){return uiText("Resumen");}, icon: 'layout-dashboard', route: [], exact: true },
  { key: 'documents', get label(){return uiText("Capítulos");}, icon: 'scr-chapter', route: ['documents'] },
  { key: 'scenes', get label(){return uiText("Escenas");}, icon: 'scr-scene', route: ['documents'], queryParams: { view: 'SCENE' } },
];

export const PROJECT_SUPPORT_DESTINATIONS: readonly ShellDestination[] = [
  { key: 'review', get label(){return uiText("Revisión");}, icon: 'scr-review', route: ['review'] },
  { key: 'ideas', get label(){return uiText("Ideas");}, icon: 'scr-idea', route: ['ideas'] },
  { key: 'story-cards', get label(){return uiText("Story Cards");}, icon: 'layers', route: ['story-cards'] },
  { key: 'media', get label(){return uiText("Galería");}, icon: 'scr-gallery', route: ['media'] },
  { key: 'search', get label(){return uiText("Búsqueda");}, icon: 'search', route: ['search'] },
  { key: 'leer', get label(){return uiText("Leer");}, icon: 'book-open', route: ['leer'] },
  { key: 'adn', get label(){return uiText('ADN');}, icon: 'dna', route: ['adn'] },
  { key: 'continuidad', get label(){return uiText("Continuidad");}, icon: 'scan-search', route: ['continuidad'] },
  { key: 'lectores', get label(){return uiText("Lectores");}, icon: 'users', route: ['lectores'] },
  { key: 'proteccion', get label(){return uiText("Protección");}, icon: 'shield', route: ['proteccion'] },
];

/** Module key → sidebar presentation, for modules the project enabled. */
export const MODULE_DESTINATIONS: Readonly<Record<string, ShellDestination>> = {
  characters: { key: 'characters', get label(){return uiText("Personajes");}, icon: 'scr-character', route: ['characters'] },
  worldbuilding: { key: 'worldbuilding', get label(){return uiText("Mundo");}, icon: 'scr-place', route: ['worldbuilding'] },
  locations: { key: 'worldbuilding', get label(){return uiText("Mundo");}, icon: 'scr-place', route: ['worldbuilding'] },
  plot: { key: 'plot', get label(){return uiText("Tramas");}, icon: 'scr-plot', route: ['plot'] },
  timeline: { key: 'timeline', get label(){return uiText("Cronología");}, icon: 'scr-timeline', route: ['timeline'] },
  relations: { key: 'connections', get label(){return uiText("Conexiones");}, icon: 'scr-relation', route: ['connections'] },
  connections: { key: 'connections', get label(){return uiText("Conexiones");}, icon: 'scr-relation', route: ['connections'] },
  manga: { key: 'manga', get label(){return uiText("Páginas");}, icon: 'panels-top-left', route: ['manga'] },
};

export function projectRoute(projectId: string, destination: ShellDestination): string[] {
  return ['/projects', projectId, ...destination.route];
}

/** One destination contract for Hub/sidebar; never accept arbitrary stored routes. */
export function workspaceModuleDestination(module: Pick<import('../models').ProjectModule,
  'id' | 'key' | 'name' | 'icon' | 'templateKey' | 'entityTypeId' | 'isCustom'>): ShellDestination {
  const identity = (module.templateKey || module.key).toUpperCase();
  const base = {key:`module-${module.id}`,label:systemModuleDisplayName(module),icon:module.icon};
  if (module.isCustom && module.entityTypeId) return {...base,route:['modules',module.id,'entities']};
  const documents: Record<string,string> = {CHAPTERS:'CHAPTER',SCENES:'SCENE',ACTS:'ACT',EPISODES:'CHAPTER',SEGMENTS:'SCENE',POEMS:'NOTE'};
  if (documents[identity]) return {...base,key:documents[identity]==='CHAPTER'?'documents':documents[identity]==='SCENE'?'scenes':`documents-${identity}`,route:['documents'],queryParams:{view:documents[identity]}};
  const routes: Record<string,string> = {CHARACTERS:'characters',IDEAS:'ideas',PLOT:'plot',TIMELINE:'timeline',RELATIONSHIPS:'connections',CONTINUITY:'continuidad',WORLDBUILDING:'worldbuilding',GALLERY:'media',MANGA:'manga',VERSIONS:'documents'};
  if (routes[identity]) return {...base,key:routes[identity],route:[routes[identity]]};
  return {...base,route:['modules',module.id,module.entityTypeId?'entities':'edit']};
}

export function workspaceNavigation(modules: readonly import('../models').ProjectModule[]): ShellDestination[] {
  const items: ShellDestination[] = [{key:'project',get label(){return uiText("Resumen");},icon:'layout-dashboard',route:[],exact:true}];
  const active = [...modules].filter(item => item.isEnabled && !item.isHidden).sort((a,b)=>a.position-b.position);
  // An empty/lyric workspace still needs access to the actual manuscript editor.
  if (!active.some(module => workspaceModuleDestination(module).key === 'documents')) items.push({key:'documents',get label(){return uiText("Escribir");},icon:'feather',route:['documents']});
  for (const module of active) {
    const item = workspaceModuleDestination(module);
    if (!items.some(existing => existing.key === item.key)) items.push(item);
  }
  for (const key of ['review','search','leer']) {
    const item = PROJECT_SUPPORT_DESTINATIONS.find(destination => destination.key === key);
    if (item && !items.some(existing => existing.key === key)) items.push(item);
  }
  items.push({key:'modules',get label(){return uiText("Personalizar herramientas");},icon:'sliders-horizontal',route:['modules']});
  return items;
}

/**
 * Derives the active destination key from a resolved URL. Kept as a pure
 * function so it can be unit-tested without a router harness.
 */
export function activeKeyForUrl(segments: readonly string[], queryParams: Record<string, unknown>): string {
  const [first, second, third, fourth] = segments;

  if (first !== 'projects') {
    if (first === 'gamification') return second ? second : 'gamification';
    if (first === 'recompensas') return queryParams['vista'] === 'tienda' ? 'store' : 'rewards';
    if (first === 'mascotas') return 'mascots';
    if (first === 'colecciones') return 'collections';
    if (first === 'escribir') return 'writer';
    if (first === 'profile') return 'profile';
    if (first === 'settings') return 'settings';
    return first || 'home';
  }

  if (!second || second === 'new') return 'projects';
  if (!third) return 'project';
  if (third === 'documents') {
    if (queryParams['view'] === 'ACT') return 'documents-ACTS';
    if (queryParams['view'] === 'NOTE') return 'documents-POEMS';
    return queryParams['view'] === 'SCENE' ? 'scenes' : 'documents';
  }
  if (third === 'modules' && fourth && !['custom', 'library'].includes(fourth)) return `module-${fourth}`;
  return third;
}
