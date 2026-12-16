export class ApiError extends Error {
  status: number;
  code: string;
  constructor(
    status: number,
    code: string,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}
export function missing(name: string): never {
  throw new ApiError(503, "not_configured", `Configure ${name} on the API.`);
}
