/** Derived knowledge only. Existing documents/entities/canon remain authoritative. */
export type OmnisScope = 'SCENE' | 'WORK' | 'UNIVERSE';
export type OmnisIndexState = 'PENDING' | 'PROCESSING' | 'INDEXED' | 'FAILED' | 'STALE';
export interface OmnisCoverage {
 readonly total: number;
 readonly indexed: number;
 readonly pending: number;
 readonly processing: number;
 readonly failed: number;
 readonly stale: number;
 readonly chunks: number;
 readonly complete: boolean;
 readonly percent: number;
 readonly revision: string;
 readonly updatedAt: string | null;
}
export interface OmnisSource {
 readonly id: string;
 readonly projectId: string;
 readonly documentId: string | null;
 readonly entityId?: string | null;
 readonly parentId: string | null;
 readonly bookId: string;
 readonly title: string;
 readonly kind: 'MANUSCRIPT' | 'ENTITY' | 'RELATIONSHIP' | 'EVENT' | 'WORLD_STATE' | 'CANON' | 'PLOT' | 'NOTE';
 readonly version: number;
 readonly updatedAt: string;
 readonly from: number;
 readonly to: number;
 readonly text: string;
 readonly sha256: string;
 readonly order: number;
 readonly score: number;
 readonly entityIds: readonly string[];
 readonly provenance: 'ORIGINAL_TEXT' | 'WRITER_DECLARED';
 readonly narrativeMode: string;
 readonly sourceField?: 'plain_text'|'metadata'|'record';
}
export interface OmnisQueryPlan {
 readonly intent: 'RELATIONSHIP_CHANGE' | 'CAUSAL' | 'TIMELINE' | 'KNOWLEDGE' | 'LOOKUP' | 'OVERVIEW';
 readonly terms: readonly string[];
 readonly stages: readonly string[];
 readonly needsMultipleSources: boolean;
}
export interface OmnisRetrieval {
 readonly scope: OmnisScope;
 readonly projectIds: readonly string[];
 readonly coverage: OmnisCoverage;
 readonly plan: OmnisQueryPlan;
 readonly sources: readonly OmnisSource[];
 readonly omittedSources: number;
 readonly omittedForBudget: number;
 readonly estimatedTokens: number;
 readonly sufficient: boolean;
 readonly limitations: readonly string[];
}
export interface OmnisUniverse { readonly id: string; readonly title: string; readonly projectIds: readonly string[]; }

export function readOmnisCoverage(value: unknown): OmnisCoverage {
 const r=value as Record<string,unknown>;
 if(!r||typeof r!=='object'||typeof r['revision']!=='string')throw Error('OMNIS_INVALID_COVERAGE');
 const n=(key:string)=>{const v=r[key];if(typeof v!=='number'||!Number.isSafeInteger(v)||v<0)throw Error('OMNIS_INVALID_COVERAGE');return v;};
 const total=n('total'),indexed=n('indexed'),pending=n('pending'),processing=n('processing'),failed=n('failed'),stale=n('stale'),chunks=n('chunks');
 if(indexed+pending+processing+failed+stale!==total)throw Error('OMNIS_INVALID_COVERAGE');
 return {total,indexed,pending,processing,failed,stale,chunks,complete:total>0&&indexed===total,
  percent:total?Math.floor(indexed*10000/total)/100:0,revision:r['revision'],
  updatedAt:typeof r['updatedAt']==='string'?r['updatedAt']:null};
}
