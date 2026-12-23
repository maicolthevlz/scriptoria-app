import { afterEach, describe, expect, it, vi } from 'vitest';

import type { ProjectRepository, SessionService } from '../../core/services';
import { CollectionsService } from './collections.service';

function installFakeStorage(): void {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => store.clear(),
    get length() {
      return store.size;
    },
    key: (index: number) => [...store.keys()][index] ?? null,
  });
}

function mocks() {
  const session = { user: () => ({ id: 'u1' }) } as unknown as SessionService;
  const projects = { listPage: vi.fn() } as unknown as ProjectRepository;
  return { session, projects };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('CollectionsService membership', () => {
  it('mueve un proyecto de A a B sin duplicarlo y avisa', () => {
    installFakeStorage();
    const { session, projects } = mocks();
    const service = new CollectionsService(session, projects);
    const a = service.create('Saga A', '#b85c34', 'folder')!;
    const b = service.create('Saga B', '#2f9f84', 'archive')!;

    service.addProject(a.id, 'p1');
    expect(service.moveNotice()).toBeNull();

    service.addProject(b.id, 'p1');
    const left = service.collections().find(c => c.id === a.id);
    const arrived = service.collections().find(c => c.id === b.id);
    expect(left?.projectIds).toEqual([]);
    expect(arrived?.projectIds).toEqual(['p1']);
    expect(service.moveNotice()).toContain('Saga A');
    expect(service.moveNotice()).toContain('Saga B');
  });

  it('no duplica al añadir dos veces a la misma colección', () => {
    installFakeStorage();
    const { session, projects } = mocks();
    const service = new CollectionsService(session, projects);
    const a = service.create('Saga A', '#b85c34', 'folder')!;

    service.addProject(a.id, 'p1');
    service.addProject(a.id, 'p1');
    expect(service.collections().find(c => c.id === a.id)?.projectIds).toEqual(['p1']);
  });

  it('quita de la colección sin tocar nada más', () => {
    installFakeStorage();
    const { session, projects } = mocks();
    const service = new CollectionsService(session, projects);
    const a = service.create('Saga A', '#b85c34', 'folder')!;

    service.addProject(a.id, 'p1');
    service.addProject(a.id, 'p2');
    service.removeProject(a.id, 'p1');
    expect(service.collections().find(c => c.id === a.id)?.projectIds).toEqual(['p2']);
    expect(projects.listPage).not.toHaveBeenCalled();
  });

  it('persiste el orden entre instancias', () => {
    installFakeStorage();
    const { session, projects } = mocks();
    const first = new CollectionsService(session, projects);
    const a = first.create('Saga A', '#b85c34', 'folder')!;
    first.addProject(a.id, 'p1');
    first.addProject(a.id, 'p2');
    first.addProject(a.id, 'p3');
    first.moveProject(a.id, 'p3', -1);

    const second = new CollectionsService(session, projects);
    expect(second.collections().find(c => c.id === a.id)?.projectIds).toEqual(['p1', 'p3', 'p2']);
  });

  it('eliminar la colección no elimina el proyecto', () => {
    installFakeStorage();
    const { session, projects } = mocks();
    const service = new CollectionsService(session, projects);
    const a = service.create('Saga A', '#b85c34', 'folder')!;
    service.addProject(a.id, 'p1');

    service.remove(a.id);
    expect(service.collections()).toEqual([]);
    // El repositorio de proyectos jamás recibe escrituras del dominio.
    expect(projects.listPage).not.toHaveBeenCalled();
  });
});
