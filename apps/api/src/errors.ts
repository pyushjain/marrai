export class ApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
export function missing(name: string): never {
  throw new ApiError(503, "not_configured", `Configure ${name} on the API.`);
}
