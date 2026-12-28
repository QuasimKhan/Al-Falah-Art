type Identity = { name?: string; phone?: string; email?: string };
export type ContactJob = {
    recordSnapshot?: { customer?: Identity };
    customerId?: Identity;
    trackingToken?: string;
};
export declare function orderContact(job: ContactJob): Identity | undefined;
export declare function contactRecipient(job: ContactJob): { phone: string; conflict: boolean };
export declare function confirmedTrackingLink(job: ContactJob, confirmed: boolean, origin: string): string;
