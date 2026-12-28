import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "../../lib/axios";
import { messageFor } from "../../lib/studio";
type Status = {
    eligible: number;
    failed: { _id: string; updatedAt: string; deliveryKey?: string; subject: string; lastError: string; uncertain: boolean }[];
    campaigns: { _id: string; updatedAt: string; providerId?: number; subject: string; state: string; count?: number; excluded?: number }[];
};
function DeliveryReview({ kind, item, refresh }: {
    kind: "email" | "campaign";
    item: { _id: string; updatedAt: string };
    refresh: () => void;
}) {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    return (
        <form className="grid gap-2 border-t py-3" onSubmit={async event => {
            event.preventDefault();
            if (busy) return;
            const form = new FormData(event.currentTarget);
            const outcome = form.get("outcome");
            if (!confirm(outcome === "accepted" ? "Close this delivery without sending again?" :
                "The provider confirmed no send. Queue this delivery again?")) return;
            setBusy(true);
            try {
                await apiClient.post("/v1/mail/resolve/" + item._id, {
                    kind, outcome, evidence: form.get("evidence"), updatedAt: item.updatedAt,
                });
                refresh();
            } catch (err) {
                setError(messageFor(err));
            } finally { setBusy(false); }
        }}>
            <p>Check provider activity before deciding. If the outcome is unclear, leave this on hold.</p>
            <label>Provider result
                <select required name="outcome" defaultValue="">
                    <option value="">Choose a verified result</option>
                    <option value="accepted">Accepted by provider · do not resend</option>
                    <option value="not-sent">Confirmed unsent · allow retry</option>
                </select>
            </label>
            <label>Evidence and provider reference
                <input name="evidence" required minLength={8} maxLength={500} />
            </label>
            <button disabled={busy}>Record decision</button>
            {error && <p role="alert">{error}</p>}
        </form>
    );
}

export function Campaigns() {
    const [subject, title] = useState(""),
        [body, text] = useState(""),
        [message, say] = useState(""),
        [busy, wait] = useState(false);
    const [key, reset] = useState("");
    const [open, toggle] = useState(false);
    const { data, refetch } = useQuery({
        queryKey: ["mail-status"],
        enabled: open,
        refetchInterval: open ? 15000 : false,
        queryFn: async () => (await apiClient.get("/v1/mail/status")).data.data as Status,
    });
    return (
        <details className="panel setup-form" onToggle={(e) => toggle(e.currentTarget.open)}>
            <summary className="cursor-pointer">Promotions and email delivery</summary>
            <form
                className="grid gap-3 my-3"
                onSubmit={async (e) => {
                    e.preventDefault();
                    if (busy || !data?.eligible) return;
                    wait(true);
                    const attempt = key || crypto.randomUUID();
                    reset(attempt);
                    try {
                        const draft = await apiClient.post("/v1/mail/campaigns", {
                            key: attempt,
                            subject,
                            body,
                        });
                        const preview = draft.data.data;
                        if (preview.state !== "draft") {
                            say("This campaign was already submitted. Check its status below.");
                            void refetch();
                            return;
                        }
                        if (!preview.count || !confirm(
                            preview.subject + "\n\n" + preview.body + "\n\nSend to at most " + preview.count +
                            " selected subscribers? New subscribers will be excluded."
                        )) {
                            reset("");
                            say(preview.count ? "Draft kept unsent." : "No eligible subscribers.");
                            return;
                        }
                        await apiClient.post("/v1/mail/campaigns/" + preview._id + "/send", {
                            confirm: true, preview: preview.preview,
                        });
                        say("Campaign queued");
                        reset("");
                        title("");
                        text("");
                        void refetch();
                    } catch (err) {
                        say(messageFor(err));
                    } finally {
                        wait(false);
                    }
                }}
            >
                <label>
                    Offer subject
                    <input
                        required
                        dir="auto"
                        maxLength={120}
                        disabled={busy}
                        value={subject}
                        onChange={(e) => {
                            reset("");
                            title(e.target.value);
                        }}
                    />
                </label>
                <label>
                    Message
                    <textarea
                        required
                        dir="auto"
                        className="w-full border p-3"
                        maxLength={5000}
                        disabled={busy}
                        value={body}
                        onChange={(e) => {
                            reset("");
                            text(e.target.value);
                        }}
                    />
                </label>
                <div className="rounded-xl border p-4">
                    <small>Preview</small>
                    <h3 dir="auto">{subject}</h3>
                    <p dir="auto" className="whitespace-pre-wrap">
                        {body}
                    </p>
                    <small>Unsubscribe</small>
                </div>
                <button disabled={busy || !data?.eligible}>
                    Review campaign · {data?.eligible ?? 0} currently eligible
                </button>
            </form>
            <p role="status">{message}</p>
            {data?.campaigns.map((c) => (
                <div key={c._id} dir="auto">
                    {c.subject} · {c.state} · {c.count ?? 0} selected · {c.excluded ?? 0} removed
                    {c.providerId && <p>Provider campaign {c.providerId}</p>}
                    {c.state === "uncertain" && <DeliveryReview key={c.updatedAt} kind="campaign" item={c} refresh={refetch} />}
                </div>
            ))}
            {data?.failed.map((f) => (
                <div key={f._id}>
                    <p dir="auto">
                        {f.subject} · {f.lastError}
                    </p>
                    {f.deliveryKey && <p className="break-all">Delivery reference {f.deliveryKey}</p>}
                    {f.uncertain && <DeliveryReview key={f.updatedAt} kind="email" item={f} refresh={refetch} />}
                    {!f.uncertain && (
                        <button
                            onClick={async () => {
                                try {
                                    await apiClient.post("/v1/mail/retry/" + f._id);
                                    void refetch();
                                } catch (err) {
                                    say(messageFor(err));
                                }
                            }}
                        >
                            Retry
                        </button>
                    )}
                </div>
            ))}
        </details>
    );
}
