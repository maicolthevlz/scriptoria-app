import type { AssistantGrounding, WritingAssistantAction, WritingAssistantResponse } from './writing-assistant.models';
import {readOmnisCoverage}from '../story-compiler/omnis/omnis.models';

export function parseWritingAssistantResponse(value: unknown, expectedAction?: WritingAssistantAction): WritingAssistantResponse | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const requestId = typeof record['requestId'] === 'string' ? record['requestId'].trim() : '';
  const action = typeof record['action'] === 'string' ? record['action'] as WritingAssistantAction : null;
  const title = typeof record['title'] === 'string' ? record['title'].trim().slice(0, 160) : '';
  const content = typeof record['content'] === 'string' ? record['content'].trim().slice(0, 12_000) : '';
  const model = typeof record['model'] === 'string' ? record['model'].trim().slice(0, 100) : '';
  const promptVersion = typeof record['promptVersion'] === 'string' ? record['promptVersion'].trim().slice(0, 100) : undefined;
  const plan = record['plan'] === 'FREE' || record['plan'] === 'PREMIUM' ? record['plan'] : undefined;
  const contextStatus = record['contextStatus'] === 'PARTIAL' || record['contextStatus'] === 'UNAVAILABLE' ? record['contextStatus'] : undefined;
  const provider = record['provider'] === 'GEMINI' || record['provider'] === 'GROQ' || record['provider'] === 'CLOUDFLARE_AI' ? record['provider'] : undefined;
  const fallback = typeof record['fallback'] === 'boolean' ? record['fallback'] : undefined;
  const remainingUnits = typeof record['remainingUnits'] === 'number' && Number.isFinite(record['remainingUnits'])
    ? Math.max(0, Math.trunc(record['remainingUnits'])) : undefined;
  const remainingRequests = typeof record['remainingRequests'] === 'number' && Number.isFinite(record['remainingRequests'])
    ? Math.max(0, Math.trunc(record['remainingRequests'])) : -1;
  const notes = Array.isArray(record['notes'])
    ? record['notes'].filter((item): item is string => typeof item === 'string').map(item => item.trim().slice(0, 300)).filter(Boolean).slice(0, 5)
    : [];
  if (!requestId || !action || (expectedAction && action !== expectedAction) || !title || !content || !model || remainingRequests < 0) return null;
  const grounding = parseGrounding(record['grounding']);
  if (record['grounding'] !== undefined && !grounding) return null;
  let omnis:WritingAssistantResponse['omnis'];
  if(record['omnis']!==undefined){const o=record['omnis']as Record<string,unknown>;
    if(!o||!['SCENE','WORK','UNIVERSE'].includes(String(o['scope']))||!Array.isArray(o['projectIds'])||o['projectIds'].some(p=>typeof p!=='string')
      ||!Number.isSafeInteger(o['sources'])||Number(o['sources'])<0||!Number.isSafeInteger(o['matchedSources'])||Number(o['matchedSources'])<0
      ||typeof o['sufficient']!=='boolean'||!Array.isArray(o['limitations'])||o['limitations'].length>20||o['limitations'].some(s=>typeof s!=='string'||s.length>200))return null;
    try{omnis={...o,coverage:readOmnisCoverage(o['coverage'])}as unknown as WritingAssistantResponse['omnis'];}catch{return null;}
  }
  return { ...(grounding ? {grounding} : {}),...(omnis?{omnis}:{}),requestId, action, title, content, notes, model, promptVersion, contextStatus, plan, remainingRequests, provider, fallback, remainingUnits };
}

function parseGrounding(value: unknown): AssistantGrounding | null {
  if (!value || typeof value !== 'object') return null;
  const r = value as Record<string, unknown>;
  if (r['status'] !== 'CITATIONS_VALIDATED' || r['coverage'] !== 'PARTIAL' || !['EXTRACTIVE', 'PROPOSAL','EVIDENCE_REPORT'].includes(String(r['contentKind'])) || typeof r['fingerprint'] !== 'string' || !/^[a-f0-9]{64}$/.test(r['fingerprint'])) return null;
  const claims = r['claims'], sources = r['sources'], limits = r['limitations'];
  if (!Array.isArray(claims) || !claims.length || claims.length > 10 || !Array.isArray(sources) || sources.length > 100 || !Array.isArray(limits) || limits.length > 5 || limits.some(s => typeof s !== 'string' || s.length > 500)) return null;
  const rows = sources as Record<string, unknown>[];
  if (rows.some(s => !s || typeof s['id'] !== 'string' || s['id'].length > 200 || !['MANUSCRIPT','LOCAL_DRAFT','CANON_DECLARATION','STRUCTURED_RECORD'].includes(String(s['kind'])) || !(s['documentId'] === null || typeof s['documentId'] === 'string') || !(s['version'] === null || Number.isInteger(s['version'])) || typeof s['sha256'] !== 'string' || !/^[a-f0-9]{64}$/.test(s['sha256']))) return null;
  const ids = new Set(rows.map(s => s['id']));
  if (claims.some(c => !c || !['SOURCE_QUOTE','INFERENCE','UNKNOWN','PROPOSAL'].includes(c.kind) || typeof c.text !== 'string' || c.text.length > 2000 || !['sourceIds','quotes','entityIds'].every(k => Array.isArray(c[k]) && c[k].length <= 8 && c[k].every((s: unknown) => typeof s === 'string' && s.length <= 2000)) || c.sourceIds.some((id: unknown) => !ids.has(id)))) return null;
  return r as unknown as AssistantGrounding;
}
