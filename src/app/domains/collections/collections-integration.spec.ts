import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  GLOBAL_DESTINATIONS,
  activeKeyForUrl,
} from '../../shared/shell/shell-navigation';

/**
 * Cableado de Colecciones dentro de la interfaz normal, verificado sin
 * harness: la ruta, la navegación, el acceso desde Biblioteca y el menú
 * del proyecto existen como texto/estructura estable.
 */
const ROOT = process.cwd();
const read = (...segments: string[]) => readFileSync(join(ROOT, ...segments), 'utf8');

describe('collections UI integration', () => {
  it('navega a /colecciones con guardia privada', () => {
    const routes = read('src', 'app', 'app.routes.ts');
    expect(routes).toMatch(/path:\s*'colecciones'[^}]*privateGuard[^}]*CollectionsPage/u);
  });

  it('expone Colecciones en la navegación global con estado activo', () => {
    const items = GLOBAL_DESTINATIONS.flatMap(group => group.items);
    expect(items).toContainEqual(
      expect.objectContaining({ key: 'collections', route: ['/colecciones'] }),
    );
    expect(activeKeyForUrl(['colecciones'], {})).toBe('collections');
  });

  it('Biblioteca enlaza a Colecciones', () => {
    const template = read('src', 'app', 'domains', 'projects', 'projects-home.page.ts');
    expect(template).toContain('routerLink="/colecciones"');
  });

  it('el menú del proyecto ofrece Mover a colección', () => {
    const template = read('src', 'app', 'domains', 'projects', 'project.page.html');
    expect(template).toContain('Mover a colección');
    expect(template).toContain('moveToCollection');
    expect(template).toContain('Sin colección');
  });

  it('el detalle de colección sigue abriendo proyectos normalmente', () => {
    const template = read('src', 'app', 'domains', 'collections', 'collections.page.ts');
    expect(template).toContain(`['/projects', project.id]`);
  });
});
