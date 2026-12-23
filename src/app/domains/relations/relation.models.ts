export interface RelationHistoryEntry {
  id: string;
  note: string;
  createdAt: string;
}

export interface EntityRelation {
  id: string;
  projectId: string;
  sourceEntityId: string;
  targetEntityId: string;
  sourceName: string;
  targetName: string;
  relationType: string;
  sourceLabel: string;
  targetLabel: string | null;
  description: string | null;
  status: string | null;
  strength: number | null;
  history: RelationHistoryEntry[];
  metadata: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateRelationInput {
  projectId: string;
  sourceEntityId: string;
  targetEntityId: string;
  relationType: string;
  sourceLabel: string;
  targetLabel?: string;
  description?: string;
  status?: string;
  strength?: number;
}

export interface UpdateRelationInput {
  sourceLabel?: string;
  targetLabel?: string;
  description?: string;
  status?: string;
  strength?: number;
  metadata?: Record<string, unknown>;
}
