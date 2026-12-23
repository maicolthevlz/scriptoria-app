import { Injectable } from "@angular/core";
import { supabase } from "../../core/services";
import {
  StoryBeat,
  StoryBeatType,
  StoryCausalRelation,
  StoryThread,
  StoryThreadEntity,
  StoryThreadType,
  TimelineOption,
} from "../../domains/plot/plot.models";
import { PlotRepository } from "../repositories/plot.repository";
import { requireMutationRow } from "../../core/supabase-mutation";
import { ProjectReadInvalidationService } from "../project-read-invalidation.service";

interface ThreadRow {
  id: string;
  project_id: string;
  title: string;
  thread_type: StoryThread["threadType"];
  description: string | null;
  status: StoryThread["status"];
  color_token: string | null;
  position: number;
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

interface BeatRow {
  id: string;
  project_id: string;
  story_thread_id: string;
  document_id: string | null;
  timeline_event_id: string | null;
  caused_by_beat_id: string | null;
  causal_relation: StoryCausalRelation;
  beat_type: StoryBeat["beatType"];
  description: string | null;
  position: number;
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

const mapThread = (row: ThreadRow): StoryThread => ({
  id: row.id,
  projectId: row.project_id,
  title: row.title,
  threadType: row.thread_type,
  description: row.description,
  status: row.status,
  colorToken: row.color_token,
  position: row.position,
  metadata: row.metadata ?? {},
  createdAt: new Date(row.created_at),
  updatedAt: new Date(row.updated_at),
});

const mapBeat = (row: BeatRow): StoryBeat => ({
  id: row.id,
  projectId: row.project_id,
  storyThreadId: row.story_thread_id,
  documentId: row.document_id,
  timelineEventId: row.timeline_event_id,
  causedByBeatId: row.caused_by_beat_id,
  causalRelation: row.causal_relation ?? "CAUSES",
  beatType: row.beat_type,
  description: row.description ?? "",
  position: row.position,
  metadata: row.metadata ?? {},
  createdAt: new Date(row.created_at),
  updatedAt: new Date(row.updated_at),
});

@Injectable({ providedIn: "root" })
export class SupabasePlotRepository extends PlotRepository {
  constructor(private readonly invalidation: ProjectReadInvalidationService) {
    super();
  }
  override async list(projectId: string): Promise<StoryThread[]> {
    const { data, error } = await supabase
      .from("story_threads")
      .select("*")
      .eq("project_id", projectId)
      .neq("status", "ARCHIVED")
      .order("position")
      .order("updated_at", { ascending: false });
    if (error) throw error;
    return ((data ?? []) as ThreadRow[]).map(mapThread);
  }

  override async get(
    projectId: string,
    threadId: string,
  ): Promise<StoryThread> {
    const { data, error } = await supabase
      .from("story_threads")
      .select("*")
      .eq("project_id", projectId)
      .eq("id", threadId)
      .single();
    if (error) throw error;
    return mapThread(data as ThreadRow);
  }

  override async create(
    projectId: string,
    title: string,
    type: StoryThreadType,
    description: string,
  ): Promise<StoryThread> {
    const { data: last, error: lastError } = await supabase
      .from("story_threads")
      .select("position")
      .eq("project_id", projectId)
      .order("position", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (lastError) throw lastError;
    const { data, error } = await supabase
      .from("story_threads")
      .insert({
        project_id: projectId,
        title: title.trim(),
        thread_type: type,
        description: description.trim() || null,
        status: "PLANNED",
        position: last ? Number(last["position"]) + 1 : 0,
        metadata: {},
      })
      .select()
      .single();
    if (error) throw error;
    const thread = mapThread(data as ThreadRow);
    this.invalidation.projectChanged(projectId);
    return thread;
  }

  override async update(
    projectId: string,
    threadId: string,
    changes: Partial<
      Pick<
        StoryThread,
        "title" | "description" | "status" | "colorToken" | "metadata"
      >
    >,
  ): Promise<StoryThread> {
    const row = {
      title: changes.title?.trim(),
      description: changes.description?.trim(),
      status: changes.status,
      color_token: changes.colorToken,
      metadata: changes.metadata,
    };
    const clean = Object.fromEntries(
      Object.entries(row).filter(([, value]) => value !== undefined),
    );
    const { data, error } = await supabase
      .from("story_threads")
      .update(clean)
      .eq("project_id", projectId)
      .eq("id", threadId)
      .select()
      .single();
    if (error) throw error;
    const thread = mapThread(data as ThreadRow);
    this.invalidation.projectChanged(projectId);
    return thread;
  }

  override async remove(projectId: string, threadId: string): Promise<void> {
    const result = await supabase
      .from("story_threads")
      .update({ status: "ARCHIVED" })
      .eq("project_id", projectId)
      .eq("id", threadId)
      .select("id")
      .maybeSingle();
    requireMutationRow(result, "La trama no se archivó.");
    this.invalidation.projectChanged(projectId);
  }

  override async listBeats(
    projectId: string,
    threadId: string,
  ): Promise<StoryBeat[]> {
    const { data, error } = await supabase
      .from("story_thread_beats")
      .select("*")
      .eq("project_id", projectId)
      .eq("story_thread_id", threadId)
      .order("position");
    if (error) throw error;
    return ((data ?? []) as BeatRow[]).map(mapBeat);
  }

  override async createBeat(
    projectId: string,
    threadId: string,
    type: StoryBeatType,
    description: string,
    documentId: string | null = null,
    eventId: string | null = null,
    causedByBeatId: string | null = null,
    causalRelation: StoryCausalRelation = "CAUSES",
    metadata: Record<string, unknown> = {},
  ): Promise<StoryBeat> {
    const { data: last, error: lastError } = await supabase
      .from("story_thread_beats")
      .select("position")
      .eq("project_id", projectId)
      .eq("story_thread_id", threadId)
      .order("position", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (lastError) throw lastError;
    const { data, error } = await supabase
      .from("story_thread_beats")
      .insert({
        project_id: projectId,
        story_thread_id: threadId,
        beat_type: type,
        description: description.trim(),
        document_id: documentId || null,
        timeline_event_id: eventId || null,
        caused_by_beat_id: causedByBeatId || null,
        causal_relation: causalRelation,
        metadata,
        position: last ? Number(last["position"]) + 1 : 0,
      })
      .select()
      .single();
    if (error) throw error;
    const beat = mapBeat(data as BeatRow);
    this.invalidation.projectChanged(projectId);
    return beat;
  }

  override async updateBeat(
    projectId: string,
    beatId: string,
    changes: Partial<
      Pick<
        StoryBeat,
        | "beatType"
        | "description"
        | "documentId"
        | "timelineEventId"
        | "causedByBeatId"
        | "causalRelation"
        | "metadata"
      >
    >,
  ): Promise<StoryBeat> {
    const row = {
      beat_type: changes.beatType,
      description: changes.description?.trim(),
      document_id: changes.documentId,
      timeline_event_id: changes.timelineEventId,
      caused_by_beat_id: changes.causedByBeatId,
      causal_relation: changes.causalRelation,
      metadata: changes.metadata,
    };
    const clean = Object.fromEntries(
      Object.entries(row).filter(([, value]) => value !== undefined),
    );
    const { data, error } = await supabase
      .from("story_thread_beats")
      .update(clean)
      .eq("project_id", projectId)
      .eq("id", beatId)
      .select("*")
      .single();
    if (error) throw error;
    const beat = mapBeat(data as BeatRow);
    this.invalidation.projectChanged(projectId);
    return beat;
  }

  override async reorderBeats(
    projectId: string,
    threadId: string,
    beats: readonly StoryBeat[],
  ): Promise<void> {
    const results = await Promise.all(
      beats.map((beat, position) =>
        supabase
          .from("story_thread_beats")
          .update({ position })
          .eq("project_id", projectId)
          .eq("story_thread_id", threadId)
          .eq("id", beat.id)
          .select("id")
          .maybeSingle(),
      ),
    );
    const failure = results.find(
      (result) => result.error || result.data === null,
    );
    if (failure)
      requireMutationRow(
        failure,
        "No se pudo confirmar el nuevo orden de la trama.",
      );
    this.invalidation.projectChanged(projectId);
  }

  override async removeBeat(projectId: string, beatId: string): Promise<void> {
    const result = await supabase
      .from("story_thread_beats")
      .delete()
      .eq("project_id", projectId)
      .eq("id", beatId)
      .select("id")
      .maybeSingle();
    requireMutationRow(result, "El punto de trama no se eliminó.");
    this.invalidation.projectChanged(projectId);
  }

  override async listEntities(
    projectId: string,
    threadId: string,
  ): Promise<StoryThreadEntity[]> {
    const { data, error } = await supabase
      .from("story_thread_entities")
      .select("entity_id,role")
      .eq("project_id", projectId)
      .eq("story_thread_id", threadId);
    if (error) throw error;
    const rows = (data ?? []) as { entity_id: string; role: string }[];
    if (!rows.length) return [];
    const entities = await supabase
      .from("entities")
      .select("id,name,type_key")
      .eq("project_id", projectId)
      .in(
        "id",
        rows.map((row) => row.entity_id),
      );
    if (entities.error) throw entities.error;
    const lookup = new Map(
      (entities.data ?? []).map((item) => [item.id as string, item]),
    );
    return rows.flatMap((row) => {
      const entity = lookup.get(row.entity_id);
      return entity
        ? [
            {
              entityId: row.entity_id,
              entityName: entity.name as string,
              entityType: entity.type_key as string,
              role: row.role,
            },
          ]
        : [];
    });
  }

  override async linkEntity(
    projectId: string,
    threadId: string,
    entityId: string,
    role: string,
  ): Promise<void> {
    const { error } = await supabase.from("story_thread_entities").insert({
      project_id: projectId,
      story_thread_id: threadId,
      entity_id: entityId,
      role: role.trim().toUpperCase(),
    });
    if (error) throw error;
    this.invalidation.projectChanged(projectId);
  }

  override async unlinkEntity(
    projectId: string,
    threadId: string,
    entityId: string,
    role: string,
  ): Promise<void> {
    const result = await supabase
      .from("story_thread_entities")
      .delete()
      .eq("project_id", projectId)
      .eq("story_thread_id", threadId)
      .eq("entity_id", entityId)
      .eq("role", role)
      .select("entity_id")
      .maybeSingle();
    requireMutationRow(result, "La entidad no se desvinculó de la trama.");
    this.invalidation.projectChanged(projectId);
  }

  override async listTimelineOptions(
    projectId: string,
  ): Promise<TimelineOption[]> {
    const { data, error } = await supabase
      .from("timeline_events")
      .select("id,title,display_date")
      .eq("project_id", projectId)
      .order("sort_value", { nullsFirst: false })
      .limit(200);
    if (error) throw error;
    return (data ?? []).map((item) => ({
      id: item.id as string,
      title: item.title as string,
      displayDate: item.display_date as string | null,
    }));
  }
}
