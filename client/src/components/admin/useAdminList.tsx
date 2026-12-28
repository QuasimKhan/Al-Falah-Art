import { useInfiniteQuery } from "@tanstack/react-query";
import { listKey, pageRows, requestAdminPage } from "../../lib/adminPages";
import { apiClient } from "../../lib/axios";

export function useAdminList<T>(key: string, path: string, params: Record<string, string | undefined> = {}, enabled = true) {
    const list = useInfiniteQuery({
        queryKey: listKey(key, params),
        queryFn: ({ pageParam, signal }) => requestAdminPage<T>(apiClient, path, params, pageParam, signal),
        initialPageParam: undefined as string | undefined,
        getNextPageParam: page => page.next,
        enabled,
        retry: false,
    });
    const rows = pageRows(list.data?.pages ?? []);
    const more = list.isError ? (
        <div role="alert" className="py-3">
            {list.isFetchNextPageError ? "Could not load more rows. " : "Could not refresh the list. "}
            <button type="button" className="underline p-2" disabled={list.isFetching}
                onClick={() => list.isFetchNextPageError ? void list.fetchNextPage() : void list.refetch()}>
                Retry
            </button>
        </div>
    ) : list.isLoading ? <p role="status" className="py-3">Loading…</p> :
        list.hasNextPage ? (
            <button type="button" className="rounded-lg border px-4 py-2 my-3" disabled={list.isFetching}
                onClick={() => void list.fetchNextPage()}>
                {list.isFetchingNextPage ? "Loading…" : "Load more"}
            </button>
        ) : rows.length ? <p role="status" className="py-2 text-sm">All {rows.length} loaded</p> : null;
    return { data: rows, more, isLoading: list.isLoading, isError: list.isError && !rows.length,
        isSuccess: list.isSuccess, refetch: list.refetch };
}
