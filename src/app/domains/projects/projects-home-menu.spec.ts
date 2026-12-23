import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

/**
 * Acciones rápidas de la tarjeta de Biblioteca, verificadas sin harness:
 * el panel existe por tarjeta, no navega solo, y cada acción delega en un
 * flujo ya existente (nada reimplementado).
 */
const ROOT = process.cwd();
const read = (...segments: string[]) => readFileSync(join(ROOT, ...segments), 'utf8');

const PAGE = 'src/app/domains/projects/projects-home.page.ts';

describe('project card quick actions', () => {
  it('muestra un botón ⋯ por tarjeta', () => {
    const source = read(PAGE);
    expect(source).toContain('class="card-menu"');
    expect(source).toContain(`aria-label]="tr('Acciones de {p0}', {p0: (project.title)})"`);
  });

  it('el click en ⋯ no abre el proyecto (detiene propagación)', () => {
    const source = read(PAGE);
    expect(source).toContain('(click)="toggleMenu(project.id, $event)"');
    expect(source).toContain('event.stopPropagation()');
  });

  it('abrir proyecto sigue usando el routerLink existente', () => {
    const source = read(PAGE);
    expect(source).toContain(`[routerLink]="['/projects', project.id]"`);
  });

  it('editar llama al flujo existente (ajustes del proyecto)', () => {
    const source = read(PAGE);
    expect(source).toContain(`['/projects', projectId, 'settings']`);
  });

  it('mover a colección delega en CollectionsService sin duplicar lógica', () => {
    const source = read(PAGE);
    expect(source).toContain('this.collectionsService.addProject(collectionId, projectId)');
    expect(source).toContain('this.collectionsService.removeProject(current, projectId)');
    expect(source).not.toContain('applySingleCollection');
  });

  it('favorito reutiliza toggleFavorite y la estrella se actualiza', () => {
    const source = read(PAGE);
    expect(source).toContain('(click)="toggleFavorite(menu); closeMenu()"');
    expect(source).toContain('[class.is-on]="project.isFavorite"');
  });

  it('duplicar reutiliza repository.duplicate', () => {
    const source = read(PAGE);
    expect(source).toContain('await this.repository.duplicate(projectId)');
  });

  it('archivar usa setStatus sin confirmación (como el Hub)', () => {
    const source = read(PAGE);
    expect(source).toContain(`await this.repository.setStatus(projectId, 'ARCHIVED',this.projects().find(project=>project.id===projectId)?.revisionToken)`);
  });

  it('eliminar pide confirmación antes de mover a papelera', () => {
    const source = read(PAGE);
    expect(source).toContain('if (!confirm(');
    expect(source).toContain(`await this.repository.setStatus(project.id, 'TRASHED',project.revisionToken)`);
  });

  it('cancelar la eliminación conserva el proyecto', () => {
    const source = read(PAGE);
    expect(source).toMatch(/if \(!confirm\(uiText\([^;]+\)\)\) return;/u);
  });

  it('eliminar permanente reutiliza el flujo existente con frase', () => {
    const source = read(PAGE);
    expect(source).toContain('ELIMINAR PROYECTO');
    expect(source).toContain('Eliminar definitivamente ahora');
    expect(source).toContain(`if (confirmation !== 'ELIMINAR PROYECTO') return;`);
    expect(source).toContain('await this.repository.deleteForever(project.id,project.revisionToken)');
  });

  it('el menú cubre proyectos de distintos estados', () => {
    const source = read(PAGE);
    expect(source).toContain(`menu.status === 'ACTIVE'`);
    expect(source).toContain(`menu.status === 'ARCHIVED'`);
    expect(source).toContain(`menu.status === 'TRASHED'`);
  });

  it('la tarjeta sigue navegable y los filtros intactos', () => {
    const source = read(PAGE);
    expect(source).toContain('class="card-title"');
    expect(source).toContain('STATUS_FILTERS');
    expect(source).toContain('formatChips');
    expect(source).toContain('favoritesOnly');
  });

  it('usa la imagen representativa resuelta para la portada de Biblioteca', () => {
    const source = read(PAGE);
    expect(source).toContain('[url]="projectCardImageUrl(project)"');
    expect(source).not.toContain('[url]="project.coverUrl"');
  });

  it('las pestañas Activos/Archivados/Papelera siguen intactas', () => {
    const source = read(PAGE);
    expect(source).toContain(`{ value: 'ACTIVE', get label(){return uiText("Activos");} }`);
    expect(source).toContain(`{ value: 'ARCHIVED', get label(){return uiText("Archivados");} }`);
    expect(source).toContain(`{ value: 'TRASHED', get label(){return uiText("Papelera");} }`);
  });

  it('el menú se cierra al elegir, al actuar y al pulsar fuera', () => {
    const source = read(PAGE);
    expect(source).toContain('class="menu-backdrop"');
    expect(source).toContain('(click)="closeMenu()"');
    expect(source).toContain('this.closeMenu();');
  });
});

describe('project card popover flotante', () => {
  it('existe una única instancia fuera del flujo de la card', () => {
    const source = read(PAGE);
    // DOM instances matter; keyboard handlers may also reference the class.
    const occurrences = source.match(/class="card-menu-popover"/gu) ?? [];
    expect(occurrences).toHaveLength(1);
    expect(source).toContain('menuProject()');
  });

  it('flota anclado sin empujar contenido (fixed + backdrop)', () => {
    const source = read(PAGE);
    expect(source).toMatch(/\.card-menu-popover\s*\{[^}]*position:\s*fixed/u);
    expect(source).toContain('[style.top.px]="menuAnchor()?.top"');
    expect(source).toContain('[style.bottom.px]="menuAnchor()?.bottom"');
    expect(source).toContain('[style.left.px]="menuAnchor()?.left"');
  });

  it('gana al `.library > :not()` que fija position/z-index de hijos directos', () => {
    // Regresión 2026-09: sin el prefijo `.library`, esa regla (0,2,0)
    // degradaba el popover y el backdrop a `position: relative; z-index: 1`
    // y las cards tapaban el menú.
    const source = read(PAGE);
    expect(source).toContain('.library .card-menu-popover');
    expect(source).toContain('.library .menu-backdrop');
  });

  it('ordena capas: contenido < cards < backdrop < popover', () => {
    const source = read(PAGE);
    const backdrop = source.match(/\.library \.menu-backdrop\s*\{[^}]*z-index:\s*(\d+)/u);
    const popover = source.match(/\.library \.card-menu-popover\s*\{[^}]*z-index:\s*(\d+)/u);
    expect(backdrop).not.toBeNull();
    expect(popover).not.toBeNull();
    expect(Number(popover![1])).toBeGreaterThan(Number(backdrop![1]));
  });

  it('la tarjeta conserva su diseño (filas y overflow intactos)', () => {
    const source = read(PAGE);
    expect(source).toContain('grid-template-rows: auto 1fr;');
    expect(source).toContain('overflow: hidden;');
    expect(source).not.toContain('card-menu-panel');
  });

  it('se cierra al mover la lista o cambiar la ventana', () => {
    const source = read(PAGE);
    expect(source).toContain('(ionScrollStart)="closeMenuOnScroll()"');
    expect(source).toContain('(window:resize)="closeMenuOnScroll()"');
  });

  it('el vidrio usa el token del sistema, no un blur hardcodeado', () => {
    const source = read(PAGE);
    expect(source).toContain('backdrop-filter: var(--scr-glass-blur);');
  });

  it('las acciones del menÃº refrescan sin desmontar las tarjetas actuales', () => {
    const source = read(PAGE);
    expect(source).toContain('preserveCurrent?: boolean');
    expect(source).toContain('await this.load({ preserveCurrent: true })');
    expect(source).toContain('this.actionError.set(message)');
  });
});
