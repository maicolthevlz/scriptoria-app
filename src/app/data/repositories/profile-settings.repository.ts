export interface ProfileSettingsRecord {
  readonly preferences: Record<string, unknown>;
  readonly displayName: string;
  readonly avatarUrl: string | null;
}

/** Persistence boundary for account preferences and profile media. */
export abstract class ProfileSettingsRepository {
  abstract getPreferences(userId: string): Promise<Record<string, unknown>>;
  abstract updatePreferences(userId: string, preferences: Record<string, unknown>): Promise<void>;
  abstract getProfile(userId: string): Promise<ProfileSettingsRecord | null>;
  abstract updateDisplayName(userId: string, displayName: string): Promise<void>;
  abstract uploadAvatar(userId: string, file: File): Promise<string | null>;
  abstract removeAvatar(userId: string): Promise<void>;
}
