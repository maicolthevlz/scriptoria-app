export abstract class AdRuntimeConfigRepository {
  abstract load(): Promise<Record<string, unknown> | null>;
}
