import type { IEnquiry, PrivateFile } from '../models/Enquiry';
import { AppError } from '../utils/AppError';

// Old proofs predate the counter. Their first replacement is version two.
export function proofVersion(job: IEnquiry) {
    return job.proofVersion ?? (job.privateProof || job.designProofUrl ? 1 : 0);
}

export function canShareProof(job: IEnquiry) {
    return ['Submitted', 'Under Review', 'Revision Requested', 'Revised by Customer'].includes(job.status)
        || (job.status === 'Content/Design Approved' && !job.privateProof && !job.designProofUrl);
}

export function checkUpload(job: IEnquiry, version: number) {
    if (!canShareProof(job) || proofVersion(job) !== version)
        throw new AppError('The proof changed or uploads are closed. Refresh the enquiry.', 409);
}

export function shareProof(job: IEnquiry, version: number, file: PrivateFile) {
    checkUpload(job, version);
    if (job.privateProof || job.designProofUrl) {
        job.proofHistory ??= [];
        job.proofHistory.push({
            version, file: job.privateProof, url: job.privateProof ? undefined : job.designProofUrl,
            note: job.revisionNote, replacedAt: new Date(),
        });
    }
    job.proofVersion = version + 1;
    job.designProofUrl = undefined;
    job.privateProof = file;
    job.revisionNote = undefined;
    job.status = 'Content/Design Approved';
}

export function decideProof(job: IEnquiry, version: number, note?: string) {
    if (job.status !== 'Content/Design Approved' || (!job.privateProof && !job.designProofUrl) ||
        version !== proofVersion(job))
        throw new AppError('This proof is no longer awaiting your decision. Check the latest version.', 409);
    if (note !== undefined && (!note.trim() || note.length > 2000))
        throw new AppError('Describe the changes in up to 2000 characters.', 400);
    job.proofVersion = version;
    job.revisionNote = note?.trim();
    job.status = note === undefined ? 'Awaiting Payment' : 'Revision Requested';
}
