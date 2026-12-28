import { phoneDigits } from "./whatsapp.js";
// Never combine a historical name with the phone on a mutable profile.
export function orderContact(job) {
    return job.recordSnapshot?.customer ?? job.customerId;
}

export function contactRecipient(job) {
    const snapshot = job.recordSnapshot?.customer;
    const phone = phoneDigits(snapshot?.phone);
    const profile = job.customerId;
    const conflict = !!profile && (phoneDigits(profile.phone) !== phone ||
        (!!profile.name && profile.name !== snapshot?.name));
    return { phone, conflict };
}

export function confirmedTrackingLink(job, confirmed, origin) {
    if (!confirmed || !contactRecipient(job).phone || !job.trackingToken) return "";
    return origin + "/track/" + encodeURIComponent(job.trackingToken);
}
