declare module "next/server" {
  export class NextRequest extends Request {}

  export class NextResponse<T = unknown> extends Response {
    static json<T = unknown>(body: T, init?: ResponseInit): NextResponse<T>;
  }
}
