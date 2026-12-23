import { Injector } from '@angular/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { SupabaseMutationNotAppliedError } from '../../core/supabase-mutation';
import { ProjectReadInvalidationService } from '../project-read-invalidation.service';
import { SupabaseDocumentRepository } from './supabase-document.repository';

/**
 * Reordenar el índice en una sola escritura.
 *
 * Lo que se protege aquí no es el orden -- eso lo decide Postgres -- sino el
 * **número de viajes**. La versión anterior lanzaba una petición por documento,
 * y cada una tomaba un bloqueo sobre la misma fila de `projects`. Si alguien
 * vuelve a convertir esto en un bucle, la primera prueba lo cuenta y falla.
 */
const mock = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn() }));
vi.mock('../../core/services', () => ({ supabase: mock }));

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const PROJECT = uuid(99);

function repo(): SupabaseDocumentRepository {
  const injector = Injector.create({
    providers: [
      { provide: ProjectReadInvalidationService, useValue: { projectChanged: vi.fn() } },
      { provide: SupabaseDocumentRepository, deps: [ProjectReadInvalidationService] },
    ],
  });
  return injector.get(SupabaseDocumentRepository);
}

describe('reordenar documentos', () => {
  beforeEach(() => {
    mock.rpc.mockReset().mockResolvedValue({ data: 3, error: null });
    mock.from.mockReset();
  });

  it('reordena veinte documentos con una sola escritura, no veinte', async () => {
    const ids = Array.from({ length: 20 }, (_, index) => uuid(index));
    await repo().reorder(PROJECT, null, 'CHAPTER', ids);

    expect(mock.rpc).toHaveBeenCalledTimes(1);
    // `from` es el camino de las escrituras sueltas: aquí no debe tocarse.
    expect(mock.from).not.toHaveBeenCalled();
  });

  it('manda el ámbito completo, incluido el padre nulo', async () => {
    const ids = [uuid(1), uuid(2)];
    await repo().reorder(PROJECT, null, 'SCENE', ids);

    expect(mock.rpc).toHaveBeenCalledWith('reorder_writer_documents', {
      target_project_id: PROJECT,
      target_document_type: 'SCENE',
      ordered_document_ids: ids,
      target_parent_id: null,
    });
  });

  it('propaga el padre cuando el índice está anidado', async () => {
    await repo().reorder(PROJECT, uuid(7), 'SCENE', [uuid(1)]);
    expect(mock.rpc.mock.calls[0]?.[1]).toMatchObject({ target_parent_id: uuid(7) });
  });

  it('conserva el orden recibido: la posición la decide el ordinal', async () => {
    const ids = [uuid(3), uuid(1), uuid(2)];
    await repo().reorder(PROJECT, null, 'CHAPTER', ids);
    expect(mock.rpc.mock.calls[0]?.[1]?.['ordered_document_ids']).toEqual(ids);
  });

  it('un índice desfasado sigue dando el mismo error que antes', async () => {
    // 22023 es lo que levanta el RPC ante un identificador ajeno al ámbito.
    // Antes esa situación la producía `requireMutationRow` en una de las N
    // escrituras; el texto no debe cambiar por un cambio de rendimiento.
    mock.rpc.mockResolvedValue({ data: null, error: { code: '22023', message: 'document_order_stale' } });
    await expect(repo().reorder(PROJECT, null, 'CHAPTER', [uuid(1)]))
      .rejects.toBeInstanceOf(SupabaseMutationNotAppliedError);
    await expect(repo().reorder(PROJECT, null, 'CHAPTER', [uuid(1)]))
      .rejects.toThrow('No se pudo reordenar uno de los documentos.');
  });

  it('un rechazo de permisos se propaga tal cual, sin disfrazarse de orden', async () => {
    const error = { code: '42501', message: 'forbidden' };
    mock.rpc.mockResolvedValue({ data: null, error });
    await expect(repo().reorder(PROJECT, null, 'CHAPTER', [uuid(1)])).rejects.toEqual(error);
  });

  it('una caída de red se propaga sin convertirse en un conflicto de orden', async () => {
    const error = { message: 'Failed to fetch' };
    mock.rpc.mockResolvedValue({ data: null, error });
    await expect(repo().reorder(PROJECT, null, 'CHAPTER', [uuid(1)])).rejects.toEqual(error);
  });

  it('una lista vacía no gasta una petición', async () => {
    await repo().reorder(PROJECT, null, 'CHAPTER', []);
    expect(mock.rpc).not.toHaveBeenCalled();
  });

  it('no invalida la lectura del proyecto si la escritura falló', async () => {
    const invalidation = { projectChanged: vi.fn() };
    const injector = Injector.create({
      providers: [
        { provide: ProjectReadInvalidationService, useValue: invalidation },
        { provide: SupabaseDocumentRepository, deps: [ProjectReadInvalidationService] },
      ],
    });
    mock.rpc.mockResolvedValue({ data: null, error: { code: '22023' } });
    await expect(injector.get(SupabaseDocumentRepository).reorder(PROJECT, null, 'CHAPTER', [uuid(1)]))
      .rejects.toBeInstanceOf(SupabaseMutationNotAppliedError);
    expect(invalidation.projectChanged).not.toHaveBeenCalled();
  });
});
