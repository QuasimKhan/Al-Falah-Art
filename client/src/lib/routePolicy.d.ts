export function routeKind(pathname: string, pages: readonly { path: string }[]): "public" | "private" | "missing";
export function updateIndexing(head: HTMLHeadElement, noindex: boolean, href?: string): void;
