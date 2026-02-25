declare namespace NodeJS {
  interface ProcessEnv {
    [key: string]: string | undefined;
    REDIS_URL?: string;
    DATABASE_URL?: string;
    OPENAI_API_KEY?: string;
    ANTHROPIC_API_KEY?: string;
  }

  interface Process {
    env: ProcessEnv;
  }
}

declare var process: NodeJS.Process;
