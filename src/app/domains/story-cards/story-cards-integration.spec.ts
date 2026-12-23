import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

/**
 * Story Cards integrado sin duplicar Plot ni tocar el compilador:
 * ruta funcional, UI con primitivas existentes y dominio aislado.
 */
const ROOT = process.cwd();
const read = (...segments: string[]) => readFileSync(join(ROOT, ...segments), 'utf8');

const SERVICE = 'src/app/domains/story-cards/story-cards.service.ts';
const PAGE = 'src/app/domains/story-cards/story-cards.page.ts';

describe('story-cards integration', () => {
  it('navega a /projects/:projectId/story-cards con guardia privada', () => {
    const routes = read('src', 'app', 'app.routes.ts');
    expect(routes).toMatch(
      /path:\s*'projects\/:projectId\/story-cards'[^}]*privateGuard[^}]*StoryCardsPage/u,
    );
  });

  it('la page usa primitivas existentes e IonContent', () => {
    const template = read(PAGE);
    expect(template).toContain('<ion-content');
    expect(template).toContain('</ion-content>');
    expect(template).toContain('app-page-header');
    expect(template).toContain('app-filter-chips');
    expect(template).toContain('app-search-field');
    expect(template).toContain('app-empty-state');
    expect(template).toContain('IonContent');
  });

  it('convierte ideas con texto precargado y respeta el inbox existente', () => {
    const template = read(PAGE);
    expect(template).toContain('Desde idea del inbox');
    expect(template).toContain('convertIdea');
    expect(template).toContain('loadInboxIdeas');
  });

  it('no ejecuta Story Compiler', () => {
    for (const file of [SERVICE, PAGE]) {
      expect(read(...file.split('/'))).not.toMatch(/story-compiler|StoryCompiler/u);
    }
  });

  it('no toca Plot: sin beats, hilos ni repositorio de tramas', () => {
    for (const file of [SERVICE, PAGE]) {
      const source = read(...file.split('/'));
      expect(source).not.toMatch(/PlotRepository|StoryBeat|StoryThread|reorderBeats/u);
    }
  });

  it('no crea persistencia remota: solo localStorage por usuario+proyecto', () => {
    const models = read('src', 'app', 'domains', 'story-cards', 'story-cards.models.ts');
    expect(models).toContain('scriptoria.story-cards.v1');
    expect(models).not.toMatch(/supabase|from\(|rpc\(/u);
    expect(read(SERVICE)).not.toMatch(/supabase/i);
  });
});
