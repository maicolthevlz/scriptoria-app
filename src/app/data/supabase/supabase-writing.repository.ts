import { Injectable } from '@angular/core';

import { supabase } from '../../core/services';
import {
  legacyWritingStatus,
  NarrativeDocument,
} from '../../domains/documents/document.models';
import {
  ContinueWritingTarget,
  CreateRevisionMarkInput,
  DocumentRevisionMark,
  FinishWritingSessionInput,
  HeartbeatWritingSessionInput,
  RevisionChecklistItem,
  RevisionReason,
  RevisionSelection,
  StartWritingSessionInput,
  UpdateRevisionMarkInput,
  WritingMode,
  WritingSession,
  WritingSessionStatus,
} from '../../domains/documents/writing.models';
import { WritingRepository } from '../repositories/writing.repository';
import type {ProductivityQuery,ProductivitySample} from '../../domains/documents/productivity.models';

interface WritingSessionRow {
  id: string;
  user_id: string;
  project_id: string;
  document_id: string;
  mode: WritingMode;
  goal_words: number | null;
  start_word_count: number;
  current_word_count: number;
  words_written: number;
  active_seconds: number;
  status: WritingSessionStatus;
  started_at: string;
  last_activity_at: string;
  ended_at: string | null;
  created_at: string;
  updated_at: string;
}

interface RevisionMarkRow {
  id: string;
  project_id: string;
  document_id: string;
  document_version: number;
  created_by: string | null;
  selection_json: Record<string, unknown> | null;
  reason: RevisionReason;
  notes: string | null;
  checklist: unknown;
  status: DocumentRevisionMark['status'];
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
}

interface ContinueDocumentRow {
  id: string;
  project_id: string;
  parent_id: string | null;
  document_type: NarrativeDocument['documentType'];
  title: string;
  summary: string | null;
  content_json: Record<string, unknown>;
  plain_text: string | null;
  status: NarrativeDocument['status'];
  writing_status?: NarrativeDocument['writingStatus'];
  position: number;
  word_count: number;
  estimated_reading_minutes: number;
  metadata: Record<string, unknown>;
  version: number;
  created_at: string;
  updated_at: string;
}

function mapSession(row: WritingSessionRow): WritingSession {
  return {
    id: row.id,
    userId: row.user_id,
    projectId: row.project_id,
    documentId: row.document_id,
    mode: row.mode,
    goalWords: row.goal_words,
    startWordCount: row.start_word_count,
    currentWordCount: row.current_word_count,
    wordsWritten: row.words_written,
    activeSeconds: row.active_seconds,
    status: row.status,
    startedAt: new Date(row.started_at),
    lastActivityAt: new Date(row.last_activity_at),
    endedAt: row.ended_at ? new Date(row.ended_at) : null,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
  };
}

function selection(value: Record<string, unknown> | null): RevisionSelection | null {
  if (
    !value ||
    typeof value['from'] !== 'number' ||
    typeof value['to'] !== 'number' ||
    typeof value['quotedText'] !== 'string'
  ) {
    return null;
  }
  return {
    from: value['from'],
    to: value['to'],
    quotedText: value['quotedText'],
  };
}

function checklist(value: unknown): RevisionChecklistItem[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap(item => {
    if (
      !item ||
      typeof item !== 'object' ||
      typeof (item as Record<string, unknown>)['id'] !== 'string' ||
      typeof (item as Record<string, unknown>)['label'] !== 'string' ||
      typeof (item as Record<string, unknown>)['done'] !== 'boolean'
    ) {
      return [];
    }
    const row = item as Record<string, unknown>;
    return [{
      id: row['id'] as string,
      label: row['label'] as string,
      done: row['done'] as boolean,
    }];
  });
}

function mapMark(row: RevisionMarkRow): DocumentRevisionMark {
  return {
    id: row.id,
    projectId: row.project_id,
    documentId: row.document_id,
    documentVersion: row.document_version,
    createdBy: row.created_by,
    selection: selection(row.selection_json),
    reason: row.reason,
    notes: row.notes ?? '',
    checklist: checklist(row.checklist),
    status: row.status,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
    resolvedAt: row.resolved_at ? new Date(row.resolved_at) : null,
  };
}

function mapDocument(row: ContinueDocumentRow): NarrativeDocument {
  return {
    id: row.id,
    projectId: row.project_id,
    parentId: row.parent_id,
    documentType: row.document_type,
    title: row.title,
    summary: row.summary,
    contentJson: row.content_json,
    plainText: row.plain_text ?? '',
    status: row.status,
    writingStatus: row.writing_status ?? legacyWritingStatus(row.status),
    position: row.position,
    wordCount: row.word_count,
    estimatedReadingMinutes: row.estimated_reading_minutes,
    metadata: row.metadata ?? {},
    version: row.version,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
  };
}

@Injectable({ providedIn: 'root' })
export class SupabaseWritingRepository extends WritingRepository {
  override async productivitySample(query:ProductivityQuery,signal?:AbortSignal):Promise<ProductivitySample>{
    const from=Date.parse(query.from),through=Date.parse(query.through);
    if(!Number.isFinite(from)||!Number.isFinite(through)||through<from||through-from>368*86400000)throw new Error('Intervalo de productividad inválido.');
    // userId is a narrowing filter, never authorization: native session/RLS
    // still decide which rows and joined project titles may be read.
    let sessions=supabase.from('writing_sessions').select('id,project_id,document_id,words_written,active_seconds,started_at,ended_at,projects(title)').eq('user_id',query.userId).eq('status','COMPLETED').gte('ended_at',query.from).lte('ended_at',query.through).order('ended_at',{ascending:false}).order('id',{ascending:false}).limit(501);
    let revisions=supabase.from('document_revision_marks').select('id,project_id,document_id,resolved_at').eq('created_by',query.userId).eq('status','RESOLVED').gte('resolved_at',query.from).lte('resolved_at',query.through).order('resolved_at',{ascending:false}).order('id',{ascending:false}).limit(501);
    if(query.projectId){sessions=sessions.eq('project_id',query.projectId);revisions=revisions.eq('project_id',query.projectId);}
    if(signal){sessions=sessions.abortSignal(signal);revisions=revisions.abortSignal(signal);}
    const [a,b]=await Promise.all([sessions,revisions]);if(a.error)throw a.error;if(b.error)throw b.error;
    const rows=(a.data??[]) as unknown as Array<{id:string;project_id:string;document_id:string;words_written:number;active_seconds:number;started_at:string;ended_at:string;projects:{title:string}|{title:string}[]|null}>;
    return {from:query.from,through:query.through,loadedAt:new Date().toISOString(),capped:rows.length>500||(b.data?.length??0)>500,
      sessions:rows.slice(0,500).map(r=>({id:r.id,projectId:r.project_id,documentId:r.document_id,projectTitle:(Array.isArray(r.projects)?r.projects[0]:r.projects)?.title??null,words:r.words_written,seconds:r.active_seconds,startedAt:r.started_at,endedAt:r.ended_at})),
      revisions:(b.data??[]).slice(0,500).map(r=>({id:r.id,projectId:r.project_id,documentId:r.document_id,resolvedAt:r.resolved_at}))};
  }
  override async activeSession(): Promise<WritingSession | null> {
    const { data, error } = await supabase
      .from('writing_sessions')
      .select('*')
      .eq('status', 'ACTIVE')
      .order('started_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw error;
    return data ? mapSession(data as WritingSessionRow) : null;
  }

  override async recentSessions(projectId: string, limit = 10): Promise<WritingSession[]> {
    const { data, error } = await supabase
      .from('writing_sessions')
      .select('*')
      .eq('project_id', projectId)
      .neq('status', 'ACTIVE')
      .order('ended_at', { ascending: false })
      .limit(Math.min(50, Math.max(1, limit)));
    if (error) throw error;
    return ((data ?? []) as WritingSessionRow[]).map(mapSession);
  }

  override async startSession(input: StartWritingSessionInput): Promise<WritingSession> {
    const { data, error } = await supabase.rpc('start_writing_session', {
      target_project_id: input.projectId,
      target_document_id: input.documentId,
      target_mode: input.mode,
      target_goal_words: input.goalWords,
      target_start_word_count: Math.max(0, input.startWordCount),
    });
    if (error) throw error;
    return this.oneSession(data);
  }

  override async heartbeatSession(
    input: HeartbeatWritingSessionInput,
  ): Promise<WritingSession> {
    const { data, error } = await supabase.rpc('heartbeat_writing_session', {
      target_session_id: input.sessionId,
      target_current_word_count: Math.max(0, input.currentWordCount),
      target_active_seconds: Math.max(0, input.activeSeconds),
      target_goal_words: input.goalWords,
    });
    if (error) throw error;
    return this.oneSession(data);
  }

  override async finishSession(input: FinishWritingSessionInput): Promise<WritingSession> {
    const { data, error } = await supabase.rpc('finish_writing_session', {
      target_session_id: input.sessionId,
      target_current_word_count: Math.max(0, input.currentWordCount),
      target_active_seconds: Math.max(0, input.activeSeconds),
      target_status: input.status,
    });
    if (error) throw error;
    return this.oneSession(data);
  }

  override async listRevisionMarks(
    projectId: string,
    documentId: string,
    includeResolved = true,
  ): Promise<DocumentRevisionMark[]> {
    let request = supabase
      .from('document_revision_marks')
      .select('*')
      .eq('project_id', projectId)
      .eq('document_id', documentId);
    if (!includeResolved) request = request.eq('status', 'OPEN');
    const { data, error } = await request
      .order('status', { ascending: true })
      .order('created_at', { ascending: false });
    if (error) throw error;
    return ((data ?? []) as RevisionMarkRow[]).map(mapMark);
  }

  override async createRevisionMark(
    input: CreateRevisionMarkInput,
  ): Promise<DocumentRevisionMark> {
    const { data, error } = await supabase.rpc('create_revision_mark', {
      target_project_id: input.projectId,
      target_document_id: input.documentId,
      target_selection: input.selection,
      target_reason: input.reason,
      target_notes: input.notes,
      target_checklist: input.checklist,
    });
    if (error) throw error;
    return this.oneMark(data);
  }

  override async updateRevisionMark(
    input: UpdateRevisionMarkInput,
  ): Promise<DocumentRevisionMark> {
    const { data, error } = await supabase.rpc('update_revision_mark', {
      target_project_id: input.projectId,
      target_mark_id: input.markId,
      target_reason: input.reason,
      target_notes: input.notes,
      target_checklist: input.checklist,
    });
    if (error) throw error;
    return this.oneMark(data);
  }

  override async setRevisionMarkResolved(
    projectId: string,
    markId: string,
    resolved: boolean,
  ): Promise<DocumentRevisionMark> {
    const { data, error } = await supabase.rpc('resolve_revision_mark', {
      target_project_id: projectId,
      target_mark_id: markId,
      target_resolved: resolved,
    });
    if (error) throw error;
    return this.oneMark(data);
  }

  override async deleteRevisionMark(projectId: string, markId: string): Promise<void> {
    const { error } = await supabase.rpc('delete_revision_mark', {
      target_project_id: projectId,
      target_mark_id: markId,
    });
    if (error) throw error;
  }

  override async continueTarget(projectId: string): Promise<ContinueWritingTarget | null> {
    const { data, error } = await supabase
      .from('documents')
      .select('*')
      .eq('project_id', projectId)
      .in('document_type', ['CHAPTER', 'SCENE'])
      .neq('status', 'TRASHED')
      .neq('status', 'ARCHIVED')
      .neq('writing_status', 'COMPLETE')
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;
    const document = mapDocument(data as ContinueDocumentRow);
    const marks = await supabase
      .from('document_revision_marks')
      .select('id', { count: 'exact', head: true })
      .eq('project_id', projectId)
      .eq('document_id', document.id)
      .eq('status', 'OPEN');
    if (marks.error) throw marks.error;
    return { document, openRevisionMarks: marks.count ?? 0 };
  }

  private oneSession(data: unknown): WritingSession {
    const row = Array.isArray(data) ? data[0] : data;
    if (!row) throw new Error('No se pudo actualizar la sesión de escritura.');
    return mapSession(row as WritingSessionRow);
  }

  private oneMark(data: unknown): DocumentRevisionMark {
    const row = Array.isArray(data) ? data[0] : data;
    if (!row) throw new Error('No se pudo actualizar la marca de revisión.');
    return mapMark(row as RevisionMarkRow);
  }
}
