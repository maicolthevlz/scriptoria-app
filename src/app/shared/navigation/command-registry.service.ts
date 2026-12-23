import {uiText} from '../i18n/ui-locale';
import { Injectable, inject } from '@angular/core';

import { SearchRepository } from '../../data/repositories/search.repository';
import { PrivacyModeService } from '../../domains/settings/privacy-mode.service';
import {
  GlobalSearchResult,
  searchResultQueryParams,
  searchResultRoute,
} from '../../domains/search/search.models';
import { CommandDescriptor, CommandGroup } from './navigation-intent';
import { ShellStateService } from '../shell/shell-state.service';

/**
 * Builds the palette's catalogue.
 *
 * Two tiers, deliberately (§5.2): navigation and actions are **local** and
 * resolve instantly from memory, while entities go to `SearchRepository` —
 * the same backend Global Search uses, debounced by the palette. Hitting the
 * network on every keystroke to find a menu item would make the fastest part
 * of the product feel like the slowest.
 */
@Injectable({ providedIn: 'root' })
export class CommandRegistryService {
  private readonly shell = inject(ShellStateService);
  private readonly search = inject(SearchRepository);
  private readonly privacy = inject(PrivacyModeService);

  /** Everything resolvable without a network round trip. */
  local(): CommandDescriptor[] {
    const projectId = this.shell.projectId();
    const commands: CommandDescriptor[] = [
      ...GLOBAL_NAVIGATION,
      ...GLOBAL_ACTIONS,
      {
        id: 'action:privacy',
        group: 'ACTION',
        label: this.privacy.enabled() ? 'Desactivar modo privacidad' : 'Activar modo privacidad',
        detail: 'Difumina títulos y portadas para leer en público',
        icon: this.privacy.enabled() ? 'eye-off' : 'lock',
        route: null,
        keywords: ['privacidad', 'privacy', 'ocultar', 'discreto'],
      },
    ];

    if (projectId) {
      for (const item of PROJECT_COMMANDS) {
        commands.push({
          ...item,
          id: `${item.id}:${projectId}`,
          route: item.route ? ['/projects', projectId, ...item.route] : null,
        });
      }
    }

    // The library strip is already in memory; offering it costs nothing and
    // makes "switch project" the fastest action in the product.
    for (const project of this.shell.recentProjects().slice(0, 8)) {
      commands.push({
        id: `project:${project.id}`,
        group: 'PROJECT',
        label: project.title,
        detail: [project.primaryGenre, `${project.progress}%`].filter(Boolean).join(' · '),
        icon: 'book-open',
        route: ['/projects', project.id],
      });
    }

    return commands.filter(command => !command.requiresProject || projectId);
  }

  /**
   * Entity results for the open project. Returns nothing outside a project
   * rather than searching every project, which would be both slow and
   * confusing — two characters named Elena in different works.
   */
  async entities(term: string, signal?: AbortSignal): Promise<CommandDescriptor[]> {
    const projectId = this.shell.projectId();
    if (!projectId || term.trim().length < 2) return [];

    const page = await this.search.search({ projectId, term: term.trim(), page: 0, signal });
    return page.items.map(result => this.toCommand(projectId, result));
  }

  isPrivacyCommand(command: CommandDescriptor): boolean {
    return command.id === 'action:privacy';
  }

  togglePrivacy(): void {
    this.privacy.toggle();
  }

  private toCommand(projectId: string, result: GlobalSearchResult): CommandDescriptor {
    const route = searchResultRoute(projectId, result);
    return {
      id: `entity:${result.id}`,
      group: GROUP_BY_RESULT[result.resultType] ?? 'NOTE',
      label: result.title,
      detail: result.snippet || result.sourceType.replaceAll('_', ' ').toLocaleLowerCase('es'),
      icon: ICON_BY_RESULT[result.resultType] ?? 'circle-dashed',
      route: route ? [...route] : null,
      queryParams: searchResultQueryParams(result) ?? undefined,
    };
  }
}

const GROUP_BY_RESULT: Readonly<Record<string, CommandGroup>> = {
  ENTITY: 'CHARACTER',
  DOCUMENT: 'DOCUMENT',
  QUICK_IDEA: 'NOTE',
  TIMELINE_EVENT: 'NOTE',
  STORY_THREAD: 'NOTE',
};

const ICON_BY_RESULT: Readonly<Record<string, string>> = {
  ENTITY: 'users',
  DOCUMENT: 'book-text',
  QUICK_IDEA: 'lightbulb',
  TIMELINE_EVENT: 'timeline',
  STORY_THREAD: 'git-branch',
};

const GLOBAL_NAVIGATION: readonly CommandDescriptor[] = [
  { id: 'nav:home', group: 'NAVIGATION', get label(){return uiText("Inicio");}, detail: 'Tu panel de escritura', icon: 'home', route: ['/home'] },
  { id: 'nav:projects', group: 'NAVIGATION', get label(){return uiText("Proyectos");}, detail: 'Tu biblioteca', icon: 'library', route: ['/projects'] },
  { id: 'nav:writer', group: 'NAVIGATION', get label(){return uiText("Escritor Mode");}, detail: 'Retomar donde lo dejaste', icon: 'pen-tool', route: ['/escribir'], keywords: ['escribir', 'writer'] },
  { id: 'nav:progress', group: 'NAVIGATION', get label(){return uiText("Progreso");}, detail: 'Tu trayectoria', icon: 'trending-up', route: ['/gamification'] },
  { id: 'nav:goals', group: 'NAVIGATION', get label(){return uiText("Metas");}, detail: 'Objetivos de escritura', icon: 'target', route: ['/gamification/goals'] },
  { id: 'nav:achievements', group: 'NAVIGATION', get label(){return uiText("Logros");}, detail: 'Insignias desbloqueadas', icon: 'trophy', route: ['/gamification/achievements'] },
  { id: 'nav:rewards', group: 'NAVIGATION', get label(){return uiText("Colección");}, detail: 'Bóveda de recompensas', icon: 'gem', route: ['/recompensas'] },
  { id: 'nav:profile', group: 'NAVIGATION', get label(){return uiText("Perfil");}, detail: 'Tu identidad de escritor', icon: 'user', route: ['/profile'] },
  { id: 'nav:settings', group: 'NAVIGATION', get label(){return uiText("Configuración");}, detail: 'Apariencia, escritura y cuenta', icon: 'settings-2', route: ['/settings'], keywords: ['ajustes', 'settings', 'preferencias'] },
];

const GLOBAL_ACTIONS: readonly CommandDescriptor[] = [
  { id: 'action:new-project', group: 'ACTION', get label(){return uiText("Crear proyecto");}, detail: 'Empezar una obra nueva', icon: 'plus', route: ['/projects', 'new', 'type'], keywords: ['nuevo', 'nueva novela'] },
];

/** Routes appended under the open project. `route` is relative on purpose. */
const PROJECT_COMMANDS: readonly (CommandDescriptor & { route: readonly string[] | null })[] = [
  { id: 'action:chapters', group: 'ACTION', get label(){return uiText("Abrir capítulos");}, detail: 'Manuscrito del proyecto', icon: 'book-text', route: ['documents'], requiresProject: true },
  { id: 'action:characters', group: 'ACTION', get label(){return uiText("Abrir personajes");}, detail: 'El elenco de la obra', icon: 'users', route: ['characters'], requiresProject: true },
  { id: 'action:world', group: 'ACTION', get label(){return uiText("Abrir mundo");}, detail: 'Lugares, objetos y culturas', icon: 'globe', route: ['worldbuilding'], requiresProject: true },
  { id: 'action:review', group: 'ACTION', get label(){return uiText("Abrir revisión");}, detail: 'Hallazgos pendientes', icon: 'check-square', route: ['review'], requiresProject: true },
  { id: 'action:dna', group: 'ACTION', get label(){return uiText("Abrir ADN del proyecto");}, detail: 'Reglas narrativas declaradas', icon: 'dna', route: ['adn'], requiresProject: true },
  { id: 'action:protection', group: 'ACTION', get label(){return uiText("Ver protección del proyecto");}, detail: 'Sincronización, versiones y respaldo', icon: 'shield', route: ['proteccion'], requiresProject: true, keywords: ['recovery', 'recuperacion', 'backup'] },
  { id: 'action:backup', group: 'ACTION', get label(){return uiText("Descargar respaldo");}, detail: 'Archivo .scriptoria de texto', icon: 'download', route: ['export'], requiresProject: true, keywords: ['scriptoria', 'exportar', 'backup'] },
  { id: 'action:read', group: 'ACTION', get label(){return uiText("Leer mi obra");}, detail: 'Modo lectura, sin editor', icon: 'book-open', route: ['leer'], requiresProject: true, keywords: ['leer', 'lectura', 'reader'] },
  { id: 'action:search', group: 'ACTION', get label(){return uiText("Buscar en el proyecto");}, detail: 'Búsqueda global', icon: 'search', route: ['search'], requiresProject: true },
];
