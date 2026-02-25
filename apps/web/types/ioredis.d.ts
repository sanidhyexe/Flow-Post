declare module "ioredis" {
  type RedisOptions = Record<string, unknown>;

  export default class Redis {
    constructor(url?: string, options?: RedisOptions);
    on(event: string, listener: (...args: any[]) => void): this;
    subscribe(...channels: string[]): Promise<number>;
    unsubscribe(...channels: string[]): Promise<number>;
    publish(channel: string, message: string): Promise<number>;
    set(key: string, value: string, ...args: Array<string | number>): Promise<"OK" | null>;
    get(key: string): Promise<string | null>;
    xadd(stream: string, id: string, ...args: string[]): Promise<string>;
    disconnect(): void;
  }
}
