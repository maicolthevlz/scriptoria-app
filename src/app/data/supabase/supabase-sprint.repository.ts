import { Injectable } from '@angular/core';

import { supabase } from '../../core/services';
import { Sprint, SprintParticipant } from '../../domains/writing-engine/sprint';
import { SprintRepository, SprintRoom } from '../repositories/sprint.repository';

interface SprintRow {
  id: string;
  host_id: string;
  code: string;
  duration_minutes: number;
  starts_at: string;
  ends_at: string;
}

interface ParticipantRow {
  user_id: string;
  display_name: string;
  start_words: number;
  current_words: number;
}

function mapSprint(row: SprintRow): Sprint {
  return {
    id: row.id,
    code: row.code,
    hostId: row.host_id,
    durationMinutes: Number(row.duration_minutes),
    startsAt: new Date(row.starts_at),
    endsAt: new Date(row.ends_at),
  };
}

function mapParticipant(row: ParticipantRow): SprintParticipant {
  return {
    userId: row.user_id,
    displayName: row.display_name,
    startWords: Number(row.start_words ?? 0),
    currentWords: Number(row.current_words ?? 0),
  };
}

@Injectable({ providedIn: 'root' })
export class SupabaseSprintRepository extends SprintRepository {
  override async create(durationMinutes: number, startWords: number): Promise<Sprint> {
    const { data, error } = await supabase.rpc('create_writing_sprint', {
      target_duration: durationMinutes,
      target_start_words: Math.max(0, Math.round(startWords)),
    });
    if (error) throw error;
    return mapSprint(one(data) as SprintRow);
  }

  override async join(code: string, startWords: number): Promise<Sprint> {
    const { data, error } = await supabase.rpc('join_writing_sprint', {
      target_code: code,
      target_start_words: Math.max(0, Math.round(startWords)),
    });
    if (error) throw error;
    return mapSprint(one(data) as SprintRow);
  }

  override async room(sprintId: string): Promise<SprintRoom | null> {
    // Dos lecturas normales y no una RPC: las políticas ya limitan lo que se
    // ve a la sala en la que se está, así que no hace falta pedir permisos
    // elevados para leer lo propio.
    const [sprintResult, participantsResult] = await Promise.all([
      supabase.from('writing_sprints').select('*').eq('id', sprintId).maybeSingle(),
      supabase
        .from('writing_sprint_participants')
        .select('user_id,display_name,start_words,current_words')
        .eq('sprint_id', sprintId)
        .order('joined_at'),
    ]);
    if (sprintResult.error) throw sprintResult.error;
    if (participantsResult.error) throw participantsResult.error;
    if (!sprintResult.data) return null;

    return {
      sprint: mapSprint(sprintResult.data as SprintRow),
      participants: ((participantsResult.data ?? []) as ParticipantRow[]).map(mapParticipant),
    };
  }

  override async report(sprintId: string, words: number): Promise<void> {
    const { error } = await supabase.rpc('report_sprint_words', {
      target_sprint_id: sprintId,
      target_words: Math.max(0, Math.round(words)),
    });
    if (error) throw error;
  }
}

function one(data: unknown): unknown {
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw new Error('El servidor no devolvió la sala.');
  return row;
}
