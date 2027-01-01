import { useState, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiClient } from '../../lib/axios';
import { messageFor } from '../../lib/studio';
const statuses = ['PENDING', 'PUBLISHED', 'HIDDEN', 'REJECTED'];
type Row = {
    _id: string;
    __v: number;
    productId: string;
    title: string;
    rating: number;
    body: string;
    status: string;
    mediaUrls: string[];
    featured?: boolean;
    adminReply?: { body: string };
    flaggedCount: number;
};
export default function Moderation() {
    const [page, go] = useState(1),
        [status, filter] = useState('PENDING'),
        [notice, say] = useState('');
    const lock = useRef(false);
    const list = useQuery({
        queryKey: ['admin-reviews', page, status],
        queryFn: async () =>
            (await apiClient.get('/v1/admin/reviews', { params: { page, status } })).data.data as Row[],
    });
    return (
        <section className="p-6 space-y-4">
            <h1 className="font-serif text-4xl">Review moderation</h1>
            <select
                aria-label="Review status"
                className="commerce-input"
                value={status}
                onChange={(e) => {
                    filter(e.target.value);
                    go(1);
                }}
            >
                {[...statuses, 'flagged'].map((s) => (
                    <option key={s}>{s}</option>
                ))}
            </select>
            <p role="status">{list.isError ? messageFor(list.error) : notice}</p>
            {list.data?.map((r) => (
                <form
                    key={r._id + r.__v}
                    className="p-5 rounded-xl border bg-card space-y-3 break-words"
                    onSubmit={async (e) => {
                        e.preventDefault();
                        if (lock.current) return;
                        lock.current = true;
                        const form = new FormData(e.currentTarget);
                        try {
                            await apiClient.patch('/v1/admin/reviews/' + r._id, {
                                version: r.__v,
                                status: form.get('status'),
                                featured: form.has('featured'),
                                reply: form.get('reply'),
                            });
                            await list.refetch();
                            say('Saved');
                        } catch (err) {
                            say(messageFor(err));
                        } finally {
                            lock.current = false;
                        }
                    }}
                >
                    <strong>
                        {r.rating} ★ · Product {r.productId} · {r.flaggedCount} reports
                    </strong>
                    <p dir="auto">
                        {r.title} {r.body}
                    </p>
                    {r.mediaUrls?.map((url) => (
                        <img alt="" key={url} width={144} height={144} src={url} />
                    ))}
                    <select name="status" className="commerce-input" defaultValue={r.status}>
                        {statuses.map((s) => (
                            <option key={s}>{s}</option>
                        ))}
                    </select>
                    <textarea
                        dir="auto"
                        name="reply"
                        className="commerce-input"
                        placeholder="Public reply"
                        defaultValue={r.adminReply?.body}
                    />
                    <label>
                        <input name="featured" type="checkbox" defaultChecked={r.featured} /> Feature review{' '}
                    </label>
                    <button className="commerce-action">Save</button>
                </form>
            ))}
            {page > 1 && (
                <button className="p-3" onClick={() => go(page - 1)}>
                    Previous
                </button>
            )}
            {list.data?.length === 10 && (
                <button className="p-3" onClick={() => go(page + 1)}>
                    Next
                </button>
            )}
        </section>
    );
}
