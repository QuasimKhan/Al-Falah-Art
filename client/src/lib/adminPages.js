export const listKey = (key, params) => [key, "pages", params];
export async function requestAdminPage(api, path, params, cursor, signal) {
    const { data: { data, pagination } } = await api.get(path, { params: { ...params, cursor, limit: 50 }, signal });
    if (!Array.isArray(data) || (pagination?.hasMore && (!pagination.nextCursor || pagination.nextCursor === cursor)))
        throw Error("The list could not be continued. Reload and try again.");
    return { items: data, next: pagination?.hasMore ? pagination.nextCursor : undefined };
}

// A selector that needs the complete set (e.g. existing names for one product)
// must not treat a partial result as authoritative after a failed request.
export async function adminOptions(api, path, params = {}, signal) {
    const pages = [];
    const seen = new Set();
    let cursor;
    do {
        if (seen.has(cursor)) throw Error("The list changed. Reload and try again.");
        seen.add(cursor);
        const page = await requestAdminPage(api, path, params, cursor, signal);
        pages.push(page);
        cursor = page.next;
    } while (cursor);
    return pageRows(pages);
}

export function pageRows(pages) {
    const items = new Map();
    for (const page of pages) for (const row of page.items) items.set(row._id, row);
    return Array.from(items.values());
}
