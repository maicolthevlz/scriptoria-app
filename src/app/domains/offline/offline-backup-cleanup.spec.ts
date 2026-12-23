import { describe, expect, it, vi } from 'vitest';
import { AndroidSqliteOfflinePersistence } from './android-sqlite-offline.persistence';

// These check the adapter transaction boundary, not native Android execution.
describe('explicit local cleanup includes the recovery mirror', () => {
  function fixture() {
    const executeTransaction = vi.fn().mockResolvedValue({});
    const adapter = Object.assign(Object.create(AndroidSqliteOfflinePersistence.prototype), {
      open: async () => ({ executeTransaction }),
    }) as AndroidSqliteOfflinePersistence;
    return { adapter, executeTransaction };
  }

  it('removes the mirror and record in one transaction for the exact local ID', async () => {
    const { adapter, executeTransaction } = fixture();
    await adapter.removeRecord('own-draft');
    expect(executeTransaction).toHaveBeenCalledTimes(1);
    const statements = executeTransaction.mock.calls[0][0];
    expect(statements).toContainEqual({ statement: 'DELETE FROM offline_record_backups WHERE local_id = ?', values: ['own-draft'] });
    expect(statements.every((item: { values: string[] }) => item.values[0] === 'own-draft')).toBe(true);
  });

  it('scopes mirror removal to the requested project before removing its records', async () => {
    const { adapter, executeTransaction } = fixture();
    await adapter.clearProject('own-project');
    const statements = executeTransaction.mock.calls[0][0] as { statement: string; values: string[] }[];
    const mirrorIndex = statements.findIndex(item => item.statement.includes('offline_record_backups'));
    const recordIndex = statements.findIndex(item => item.statement.startsWith('DELETE FROM offline_records'));
    expect(mirrorIndex).toBeGreaterThanOrEqual(0);
    expect(mirrorIndex).toBeLessThan(recordIndex);
    expect(statements[mirrorIndex].statement).toContain('SELECT local_id FROM offline_records WHERE project_id = ?');
    expect(statements.every(item => item.values[0] === 'own-project')).toBe(true);
  });

  it('includes recovery mirrors in the existing explicit clear-all transaction', async () => {
    const { adapter, executeTransaction } = fixture();
    await adapter.clearAll();
    expect(executeTransaction.mock.calls[0][0]).toContainEqual({ statement: 'DELETE FROM offline_record_backups' });
    expect(executeTransaction).toHaveBeenCalledTimes(1);
  });
});
