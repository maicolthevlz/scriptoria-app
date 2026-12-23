export abstract class ProjectThemeRepository {
  abstract getRewardTheme(projectId: string): Promise<string | null>;
  abstract setRewardTheme(projectId: string, themeToken: string | null): Promise<void>;
}
