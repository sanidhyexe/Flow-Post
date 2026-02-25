declare module "zod" {
  export type infer<T> = any;

  type SafeParseSuccess<T> = { success: true; data: T };
  type SafeParseFailure = { success: false; error: { flatten: () => unknown } };

  interface ZodType<T = any> {
    optional(): ZodType<T | undefined>;
    min(length: number): ZodType<T>;
    max(length: number): ZodType<T>;
    url(): ZodType<T>;
    array(): ZodType<T[]>;
    refine(check: (value: T) => boolean, params?: { message?: string }): ZodType<T>;
    safeParse(value: unknown): SafeParseSuccess<T> | SafeParseFailure;
  }

  interface ZodObject<T extends Record<string, any>> extends ZodType<T> {}

  export const z: {
    string(): ZodType<string>;
    object<T extends Record<string, any>>(shape: T): ZodObject<{ [K in keyof T]: any }>;
    array<T>(schema: ZodType<T>): ZodType<T[]>;
    infer<TSchema>(schema: TSchema): infer<TSchema>;
  };
}
