import { useLabels } from "../lib/labels";
import { useId, useEffect, useRef, useState, type ComponentProps } from "react";
import { apiClient } from "../lib/axios";

export type FileInfo = { originalName: string; mimeType: string };

function Thumbnail({ url, retry }: { url: string; retry?: () => void }) {
    const tr = useLabels();
    const [state, setState] = useState<"loading" | "ready" | "error">("loading");
    return state === "error" ? (
        <span role="status">
            {tr("Preview unavailable.")}{" "}
            {retry && (
                <button type="button" className="underline" onClick={retry}>
                    {tr("Try again")}</button>
            )}
        </span>
    ) : (
        <span className="block" aria-busy={state === "loading"}>
            {state === "loading" && <span role="status">{tr("Loading preview…")}</span>}
            <img
                className="max-h-36 max-w-full rounded"
                referrerPolicy="no-referrer"
                alt={tr("Artwork preview")}
                src={url}
                onLoad={() => setState("ready")}
                onError={() => setState("error")}
            />
        </span>
    );
}

export function LocalFile({ file }: { file: File }) {
    const tr = useLabels();
    const [preview, setPreview] = useState<{ file: File; url: string }>();
    useEffect(() => {
        const url = URL.createObjectURL(file);
        const frame = requestAnimationFrame(() => setPreview({ file, url }));
        return () => {
            cancelAnimationFrame(frame);
            URL.revokeObjectURL(url);
        };
    }, [file]);
    if (preview?.file !== file) return <span role="status">{tr("Preparing preview…")}</span>;
    return (
        <span className="block my-2 rounded-lg border p-3 break-all">
            {file.type === "application/pdf" ? (
                <strong>PDF · </strong>
            ) : (
                <Thumbnail key={preview.url} url={preview.url} />
            )}
            <bdi>{file.name}</bdi>
            <span className="flex flex-wrap gap-4 underline">
                <a href={preview.url} target="_blank" rel="noreferrer">
                    {tr("View in New Tab")}</a>
                <a href={preview.url} download={file.name}>
                    {tr("Download")}</a>
            </span>
        </span>
    );
}

export function FilePicker({ onChange, accept, ...props }: ComponentProps<"input">) {
    const tr = useLabels();
    const errorId = useId();
    const [file, set] = useState<File>(),
        [problem, warn] = useState("");
    const input = useRef<HTMLInputElement>(null);
    useEffect(() => {
        const form = input.current?.form;
        function clear() {
            set(undefined);
            warn("");
        }
        form?.addEventListener("reset", clear);
        return () => form?.removeEventListener("reset", clear);
    }, []);
    const limit = accept?.includes("application/pdf") ? 20 : 10;
    return (
        <>
            <input
                {...props}
                aria-invalid={problem ? true : props["aria-invalid"]}
                aria-describedby={[props["aria-describedby"], problem && errorId].filter(Boolean).join(" ") || undefined}
                ref={input}
                type="file"
                accept={accept}
                onChange={(e) => {
                    const value = e.currentTarget.files?.[0];
                    const invalid =
                        value &&
                        (!accept?.split(",").includes(value.type) ||
                            !value.size ||
                            value.size > limit * 1024 * 1024);
                    if (invalid) e.currentTarget.value = "";
                    warn(invalid ? "Choose a supported, non-empty file up to " + limit + " MiB." : "");
                    set(invalid ? undefined : value);
                    onChange?.(e);
                }}
            />
            {problem && <span id={errorId} role="alert">{tr(problem)}</span>}
            {file && <LocalFile file={file} />}
        </>
    );
}

// Sign on demand so a saved page never reuses an expired download link.
export function PrivateFile({ file, path }: { file: FileInfo; path: string }) {
    const tr = useLabels();
    const [busy, wait] = useState(false),
        [problem, warn] = useState(""),
        [image, show] = useState("");
    async function load(mode: "preview" | "open" | "download") {
        if (busy) return;
        const tab = mode === "preview" ? null : window.open("about:blank", "_blank");
        if (mode !== "preview" && !tab) {
            warn("Allow pop-ups to open this file.");
            return;
        }
        if (tab) tab.opener = null;
        wait(true);
        warn("");
        if (!tab) show("");
        try {
            const { data } = await apiClient.get(path + "/url", {
                params: { download: mode === "download" ? 1 : 0 },
            });
            const link = new URL(data.data.url);
            if (link.protocol !== "https:") throw Error();
            if (tab) tab.location.replace(link.href);
            else show(link.href);
        } catch {
            tab?.close();
            warn("File unavailable. Try again or ask the studio for a new copy.");
        } finally {
            wait(false);
        }
    }
    const pdf = file.mimeType === "application/pdf";
    return (
        <div className="w-full min-w-0 rounded-xl border p-3 text-sm break-all" aria-busy={busy}>
            {pdf && <strong>PDF · </strong>}
            <bdi>{file.originalName}</bdi>
            {image && !pdf && <Thumbnail key={image} url={image} retry={() => void load("preview")} />}
            <div className="flex flex-wrap gap-x-4 print-job-actions">
                {!pdf && !image && (
                    <button
                        type="button"
                        disabled={busy}
                        className="underline min-h-11"
                        onClick={() => void load("preview")}
                    >
                        {tr("Preview image")}</button>
                )}
                <button
                    type="button"
                    disabled={busy}
                    className="underline min-h-11"
                    onClick={() => void load("open")}
                >
                    {tr("View in New Tab")}</button>
                <button
                    type="button"
                    disabled={busy}
                    className="underline min-h-11"
                    onClick={() => void load("download")}
                >
                    {tr("Download")}</button>
            </div>
            {busy && <span role="status">{tr("Getting file…")}</span>}
            {problem && <span role="alert">{tr(problem)}</span>}
        </div>
    );
}

export function LinkedFile({
    url,
    download,
    mime,
    refresh,
}: {
    url: string;
    download?: string;
    mime?: string;
    refresh: () => void;
}) {
    const tr = useLabels();
    return (
        <div className="my-2 p-3 border rounded-lg">
            {mime === "application/pdf" ? (
                <strong>PDF</strong>
            ) : mime?.startsWith("image/") ? (
                <Thumbnail key={url} url={url} retry={refresh} />
            ) : (
                <strong>{tr("Document")}</strong>
            )}
            <div className="flex flex-wrap gap-3 underline">
                <a href={url} target="_blank" rel="noreferrer">
                    {tr("View in New Tab")}</a>
                {download && (
                    <a href={download} rel="noreferrer">
                        {tr("Download")}</a>
                )}
                <button type="button" onClick={refresh}>
                    {tr("Refresh link")}</button>
            </div>
        </div>
    );
}
