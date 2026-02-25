import Redis from "ioredis";

function getRedisUrl(): string {
  return process.env.REDIS_URL ?? "redis://localhost:6379";
}

let redisClient: Redis | null = null;

export function getRedisClient(): Redis {
  if (!redisClient) {
    redisClient = new Redis(getRedisUrl(), {
      maxRetriesPerRequest: null,
      lazyConnect: true
    });
  }
  return redisClient;
}

export function createRedisSubscriber() {
  return new Redis(getRedisUrl(), {
    maxRetriesPerRequest: null,
    lazyConnect: true
  });
}
