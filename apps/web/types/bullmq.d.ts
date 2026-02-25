declare module "bullmq" {
  export type JobsOptions = {
    removeOnComplete?: number | boolean;
    removeOnFail?: number | boolean;
    attempts?: number;
    backoff?: {
      type: string;
      delay: number;
    };
  };

  export class Queue<DataType = any> {
    constructor(name: string, options?: { connection?: unknown; defaultJobOptions?: JobsOptions });
    add(name: string, data: DataType): Promise<{ id: string | number }>;
    getJob(id: string | number): Promise<{
      id: string | number;
      progress: unknown;
      getState(): Promise<string>;
    } | null>;
  }
}
