export interface PushIdentityPort {
  login(userId: string): Promise<void>;
  logout(): Promise<void>;
  optOut(): Promise<void>;
  optIn(): Promise<void>;
  hasPermission(): Promise<boolean>;
}

/** Serializes native identity mutations, including logout during an in-flight login. */
export class PushIdentityCoordinator {
  private queue: Promise<void> = Promise.resolve();
  private linked: string | null | undefined;

  constructor(private readonly port: PushIdentityPort) {}

  sync(userId: string | null, enabled: boolean): Promise<void> {
    this.queue = this.queue.catch(() => undefined).then(async () => {
      if (userId !== this.linked) {
        await this.port.optOut();
        await this.port.logout();
        this.linked = null;
        if (userId) {
          await this.port.login(userId);
          this.linked = userId;
        }
      }
      // SDK optIn may prompt. Background preference/session sync must not.
      if (userId && enabled && await this.port.hasPermission()) await this.port.optIn();
      else await this.port.optOut();
    });
    return this.queue;
  }
}
