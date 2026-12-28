export function resolveApiBase(value?: string, options?: { development?: boolean; split?: boolean; local?: boolean }): string;
export function checkApiResponse<T>(response: T): T;
export function publicOrigin(value: string, local?: boolean): string;
export function sessionWarning(error: unknown, signedInRedirect: boolean): string;
