import { Injectable } from "@angular/core";

import { supabase } from "../../core/services";
import {
  CreateStoryCanonVersionInput,
  StoryCanonRepository,
} from "../repositories/story-canon.repository";
import { ProjectReadInvalidationService } from "../project-read-invalidation.service";
import { StoryCanonContract } from "../../domains/story-compiler/story-intelligence.models";

interface StoryCanonRow {
  id: string;
  project_id: string;
  contract_key: string;
  version: number;
  title: string;
  description: string | null;
  condition: Record<string, unknown>;
  constraint_data: Record<string, unknown>;
  severity: StoryCanonContract["severity"];
  scope: Record<string, unknown>;
  active_from_event_id: string | null;
  active_until_event_id: string | null;
  exceptions: unknown;
  enabled: boolean;
  supersedes_id: string | null;
  created_at: string;
  updated_at: string;
}

@Injectable({ providedIn: "root" })
export class SupabaseStoryCanonRepository extends StoryCanonRepository {
  constructor(private readonly invalidation: ProjectReadInvalidationService) {
    super();
  }

  override async list(projectId: string): Promise<StoryCanonContract[]> {
    const { data, error } = await supabase
      .from("story_canon_contracts")
      .select("*")
      .eq("project_id", projectId)
      .order("contract_key")
      .order("version", { ascending: false });
    if (error) throw error;
    return ((data ?? []) as StoryCanonRow[]).map(mapCanonRow);
  }

  override async createVersion(
    input: CreateStoryCanonVersionInput,
  ): Promise<StoryCanonContract> {
    const { data, error } = await supabase.rpc(
      "create_story_canon_contract_version",
      {
        target_project_id: input.projectId,
        target_contract_key: slug(input.contractKey || input.title),
        target_title: input.title.trim(),
        target_description: input.description.trim(),
        target_condition: input.condition,
        target_constraint: input.constraint,
        target_severity: input.severity,
        target_scope: input.scope,
        target_active_from_event_id: input.activeFromEventId,
        target_active_until_event_id: input.activeUntilEventId,
        target_exceptions: [...input.exceptions],
      },
    );
    if (error) throw error;
    const row = Array.isArray(data) ? data[0] : data;
    const contract = mapCanonRow(row as StoryCanonRow);
    this.invalidation.projectChanged(input.projectId);
    return contract;
  }

  override async setEnabled(
    projectId: string,
    contractId: string,
    enabled: boolean,
  ): Promise<void> {
    const { error } = await supabase.rpc("set_story_canon_contract_enabled", {
      target_project_id: projectId,
      target_contract_id: contractId,
      target_enabled: enabled,
    });
    if (error) throw error;
    this.invalidation.projectChanged(projectId);
  }
}

function mapCanonRow(row: StoryCanonRow): StoryCanonContract {
  return {
    id: row.id,
    projectId: row.project_id,
    contractKey: row.contract_key,
    version: row.version,
    title: row.title,
    description: row.description ?? "",
    condition: row.condition ?? {},
    constraint: row.constraint_data ?? {},
    severity: row.severity,
    scope: row.scope ?? {},
    activeFromEventId: row.active_from_event_id,
    activeUntilEventId: row.active_until_event_id,
    exceptions: Array.isArray(row.exceptions)
      ? row.exceptions.filter(
          (item): item is string => typeof item === "string",
        )
      : [],
    enabled: row.enabled,
    supersedesId: row.supersedes_id,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
  };
}

function slug(value: string): string {
  const normalized = value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/gu, "-")
    .replace(/^-+|-+$/gu, "")
    .slice(0, 80);
  return normalized.length >= 2 ? normalized : `canon-${Date.now()}`;
}
