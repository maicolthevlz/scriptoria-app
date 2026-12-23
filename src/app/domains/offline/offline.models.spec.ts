import { describe, expect, it } from 'vitest';
import { canTransitionOffline, createOfflineRecord, textDocumentJson } from './offline.models';

describe('offline helpers', () => {
  it('crea fichas locales sin identificador remoto', () => {
    // SEC-001: el borrador se estampa con su dueño al crearse.
    const value = createOfflineRecord({ userId: 'u1', projectId: 'p', kind: 'ENTITY_SHEET', title: '  Ada  ', content: 'Perfil', entityType: 'CHARACTER' }, new Date('2026-01-01T00:00:00Z'));
    expect(value.title).toBe('Ada'); expect(value.remoteId).toBeNull(); expect(value.syncState).toBe('LOCAL');
    expect(value.userId).toBe('u1');
  });
  it('convierte texto en contenido estructurado', () => {
    const json = textDocumentJson('Uno\n\nDos') as { content: unknown[] }; expect(json.content).toHaveLength(2);
  });
  it('no permite saltar de local a sincronizado sin pasar por la cola', () => expect(canTransitionOffline('LOCAL', 'SYNCED')).toBe(false));
});
