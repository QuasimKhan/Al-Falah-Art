import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "../../lib/axios";
import { messageFor } from "../../lib/studio";
type Status = {
    eligible: number;
    failed: { _id: string; subject: string; lastError: string; uncertain: boolean }[];
    campaigns: { _id: string; subject: string; state: string; count?: number; excluded?: number }[];
};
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
                    if (
                        busy ||
                        !data?.eligible ||
                        !confirm("Send this offer to up to " + data.eligible + " opted-in addresses?")
                    )
                        return;
                    wait(true);
                    const attempt = key || crypto.randomUUID();
                    reset(attempt);
                    try {
                        const draft = await apiClient.post("/v1/mail/campaigns", {
                            key: attempt,
                            subject,
                            body,
                        });
                        await apiClient.post("/v1/mail/campaigns/" + draft.data.data._id + "/send", {
                            confirm: true,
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
                    Review and send to {data?.eligible ?? 0} subscribers
                </button>
            </form>
            <p role="status">{message}</p>
            {data?.campaigns.map((c) => (
                <p key={c._id} dir="auto">
                    {c.subject} · {c.state} · {c.count ?? 0} selected · {c.excluded ?? 0} removed
                </p>
            ))}
            {data?.failed.map((f) => (
                <div key={f._id}>
                    <p dir="auto">
                        {f.subject} · {f.lastError}
                    </p>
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
