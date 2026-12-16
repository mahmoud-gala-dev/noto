export {};

declare global {
  interface NotoBridge {
    platform: 'desktop';
    invoke(method: string, args: unknown[]): Promise<unknown>;
    minimize(): void;
    maximize(): void;
    close(): void;
  }

  interface Window {
    noto?: NotoBridge;
  }
}
