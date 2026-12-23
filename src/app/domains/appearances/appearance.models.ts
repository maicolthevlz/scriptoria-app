export type AppearanceKind = 'DOCUMENT' | 'EVENT';

export interface CharacterAppearance {
  key: string;
  linkId: string | null;
  projectId: string;
  entityId: string;
  kind: AppearanceKind;
  targetId: string;
  targetType: string;
  title: string;
  role: string;
  detail: string | null;
  route: string | null;
}

export interface AppearanceOption {
  id: string;
  type: string;
  title: string;
  detail: string | null;
}
