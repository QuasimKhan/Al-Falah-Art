import { pollEvery } from "../../lib/requestPolicy";
import { answerRows } from "../../lib/legacyAnswers";
import { refreshViews } from "../../lib/refresh";
import { orderContact } from "../../lib/orderContact";
import { ContactActions } from "../../components/admin/OrderActions";
import { FilePicker, LinkedFile } from "../../components/ArtworkPreview";
import { PaymentSummary } from "../../components/PaymentSummary";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { normalizeClientReturnTo } from "../../../../shared/returnPath.mjs";
import { Link, useParams, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2, ArrowLeft, UploadCloud } from "lucide-react";
import { apiClient } from "../../lib/axios";
import { Button } from "../../components/ui/button";
import { Badge } from "../../components/ui/badge";
import { Label } from "../../components/ui/label";
import { Textarea } from "../../components/ui/textarea";

function SubmittedContent({ children }: { children: ReactNode }) {
    const region = useRef<HTMLDivElement>(null);
    const [overflow, setOverflow] = useState(false);
    useEffect(() => {
        const el = region.current!;
        const observer = new ResizeObserver(() => setOverflow(el.scrollHeight > el.clientHeight));
        observer.observe(el);
        observer.observe(el.firstElementChild!);
        return () => observer.disconnect();
    }, []);
    return (
        <div ref={region} role="region" aria-labelledby="submitted-heading" tabIndex={overflow ? 0 : undefined}
            className="text-sm bg-gray-50 p-4 rounded-md overflow-auto max-h-[400px] wrap-anywhere focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
            <div className="space-y-4">{children}</div>
        </div>
    );
}

export const EnquiryDetail = () => {
    const { id } = useParams();
    const navigate = useNavigate();
    const [params] = useSearchParams();
    const back = params.get("queue") === "legacy" && normalizeClientReturnTo("/admin/orders?" + params) || "/admin/orders?queue=legacy";
    const queryClient = useQueryClient();
    const [notice, setNotice] = useState("");
    const [file, setFile] = useState<{ value: File; version: number; id: string } | null>(null);
    const [adminNotes, setAdminNotes] = useState("");

    const { data: enq, isLoading, error, refetch } = useQuery({
        queryKey: ["admin-enquiry", id],
        refetchInterval: pollEvery(4500),
        queryFn: async () => {
            const res = await apiClient.get(`/v1/enquiries/admin/${id}`);
            return res.data.data;
        },
    });

    const [progress, reportProgress] = useState(0);
    const uploadMutation = useMutation({
        mutationFn: async (formData: FormData) => {
            reportProgress(0);
            return await apiClient.patch(`/v1/enquiries/admin/${id}/proof`, formData, {
                headers: { "Content-Type": "multipart/form-data" },
                onUploadProgress: (e) => reportProgress(Math.round((e.progress || 0) * 100)),
            });
        },
        onSuccess: async () => {
            setFile(null);
            setAdminNotes("");
            await refreshViews(queryClient, "orders");
            setNotice("Proof uploaded successfully.");
        },
    });

    const handleUpload = (e: React.FormEvent) => {
        e.preventDefault();
        if (!file || uploadMutation.isPending) return;
        setNotice("");
        if (file.version !== enq.proofVersion || file.id !== enq._id)
            return setNotice("The proof changed. Review the latest request and choose a file again.");

        const formData = new FormData();
        formData.append("proofImage", file.value);
        formData.append("proofVersion", String(file.version));
        if (adminNotes) formData.append("adminNotes", adminNotes);

        uploadMutation.mutate(formData);
    };

    if (isLoading)
        return (
            <div className="p-12 flex justify-center">
                <Loader2 className="animate-spin h-8 w-8 text-blue-600" />
            </div>
        );
    if (!enq) return <div className="p-12" role="alert">
        {(error as { response?: { status?: number } })?.response?.status === 404 ? "Enquiry not found." : "Could not load this enquiry."}
        <button className="secondary" onClick={() => void refetch()}>Retry</button> <Link className="underline" to={back}>Back to enquiries</Link>
    </div>;

    return (
        <div className="space-y-6 max-w-5xl">
            <div className="flex flex-wrap items-center gap-4 mb-6">
                <Button variant="outline" size="sm" onClick={() => navigate(back)}>
                    <ArrowLeft className="w-4 h-4 me-2 rtl:rotate-180" /> Back
                </Button>
                <h1>Enquiry Details</h1>
                <Badge>{enq.status}</Badge>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Left Column: Customer Details & JSON Content */}
                <div className="space-y-6">
                    <div className="bg-white p-6 border rounded-lg shadow-sm">
                        <h3 className="text-lg font-semibold mb-4 border-b pb-2">Customer & Financials</h3>
                        <div className="space-y-2 text-sm">
                            <p>
                                <strong>Name:</strong> <bdi>{orderContact(enq)?.name}</bdi>
                            </p>
                            <p>
                                <strong>Phone:</strong> <bdi>{orderContact(enq)?.phone}</bdi>
                            </p>
                            <p>
                                <strong>Product:</strong> {enq.productId?.name}
                            </p>
                            <p>
                                <strong>Quantity:</strong> {enq.quantity}
                            </p>
                            <PaymentSummary order={enq} />
                            <ContactActions
                                job={{
                                    legacy: true,
                                    _id: enq._id,
                                    __v: enq.__v,
                                    trackingToken: enq.trackingToken,
                                    orderNumber: enq._id,
                                    state: enq.status,
                                    customerId: enq.customerId,
                                    recordSnapshot: enq.recordSnapshot,
                                    fulfillmentMode: enq.deliveryMode === "Delivery" ? "courier" : "pickup",
                                    estimatedReadyDate: enq.estimatedReadyDate,
                                    estimatedDeliveryDate: enq.estimatedDeliveryDate,
                                    paymentSummary: { outstandingPaise: enq.balanceDue },
                                    paymentReview: enq.paymentReview,
                                }}
                            />
                        </div>
                    </div>

                    <div className="bg-white p-6 border rounded-lg shadow-sm">
                        <h3 className="text-lg font-semibold mb-4 border-b pb-2" id="submitted-heading">Submitted Content</h3>
                        <SubmittedContent>
                            {answerRows(enq.formData, enq.formSchemaSnapshot).map(({ path, title, text, dir }) => (
                                <div key={path} className="border-b border-gray-200 pb-2 last:border-0">
                                    <span className="font-semibold capitalize text-gray-700">
                                        <bdi>{title}</bdi>
                                    </span>
                                    <p className="whitespace-pre-wrap mt-1 text-gray-900" dir={dir}>
                                        {text}
                                    </p>
                                </div>
                            ))}
                        </SubmittedContent>

                        {enq.attachments && enq.attachments.length > 0 && (
                            <div className="mt-4">
                                <h4 className="font-semibold text-sm mb-2">Customer Attachments:</h4>
                                <div className="flex gap-2 flex-wrap">
                                    {enq.attachments.map((url: string, i: number) => (
                                        <LinkedFile
                                            key={i}
                                            url={url}
                                            download={enq.attachmentDownloads?.[i]}
                                            mime={enq.attachmentTypes?.[i]}
                                            refresh={() =>
                                                void queryClient.invalidateQueries({
                                                    queryKey: ["admin-enquiry", id],
                                                })
                                            }
                                        />
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>
                </div>

                {/* Right Column: Upload Proof */}
                <div className="bg-white p-6 border rounded-lg h-fit">
                    <h3 className="text-lg font-semibold mb-4 border-b pb-2">Design Proofing</h3>

                    <p id="proof-result" role="status">{uploadMutation.isPending ? "Uploading proof " + progress + "%" : notice}</p>
                    {uploadMutation.isError && (
                        <p role="alert" id="proof-error">
                            The proof could not be uploaded. Refresh the enquiry before trying again.
                        </p>
                    )}
                    {enq.designProofUrl && (
                        <LinkedFile
                            url={enq.designProofUrl}
                            download={enq.proofDownload}
                            mime={enq.proofType}
                            refresh={() =>
                                void queryClient.invalidateQueries({ queryKey: ["admin-enquiry", id] })
                            }
                        />
                    )}
                    {enq.revisionNote && <p className="whitespace-pre-wrap" dir="auto">Changes requested on proof {enq.proofVersion} · {enq.revisionNote}</p>}
                    {!enq.canUploadProof ? (
                        <div className="space-y-4">
                            <div className="bg-green-50 text-green-700 p-3 rounded text-sm font-medium border border-green-200">
                                {enq.designProofUrl ? "Proof " + enq.proofVersion + " shared" : "Proof uploads are closed"}
                            </div>
                            {enq.adminNotes && (
                                <p className="text-sm text-gray-600 bg-gray-50 p-3 rounded">
                                    <strong>Notes:</strong> {enq.adminNotes}
                                </p>
                            )}
                        </div>
                    ) : (
                        <form key={enq._id + ":" + enq.proofVersion} onSubmit={handleUpload} className="space-y-4">
                            <div className="space-y-2">
                                <Label htmlFor="proof-file">Upload exported design (JPG, PNG, WebP or PDF, up to 20 MiB)</Label>
                                <FilePicker
                                    type="file"
                                    accept="image/jpeg,image/png,image/webp,application/pdf"
                                    id="proof-file"
                                    disabled={uploadMutation.isPending}
                                    aria-describedby={uploadMutation.isError ? "proof-error" : uploadMutation.isPending ? "proof-progress" : "proof-result"}
                                    onChange={(e) => {
                                        setNotice("");
                                        uploadMutation.reset();
                                        const value = e.target.files?.[0];
                                        setFile(value ? { value, version: enq.proofVersion, id: enq._id } : null);
                                    }}
                                    required
                                />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="proof-notes">Internal notes</Label>
                                <Textarea
                                    id="proof-notes" dir="auto" disabled={uploadMutation.isPending}
                                    aria-describedby={uploadMutation.isError ? "proof-error" : undefined}
                                    maxLength={2000}
                                    value={adminNotes}
                                    onChange={(e) => setAdminNotes(e.target.value)}
                                    placeholder="Notes for studio staff"
                                />
                            </div>
                            {uploadMutation.isPending && (
                                <progress id="proof-progress" aria-label="Proof upload" value={progress} max={100} />
                            )}
                            <Button type="submit" className="w-full" disabled={uploadMutation.isPending}>
                                {uploadMutation.isPending ? (
                                    <Loader2 className="animate-spin h-4 w-4 mr-2" />
                                ) : (
                                    <UploadCloud className="h-4 w-4 mr-2" />
                                )}
                                Upload Proof & Request Approval
                            </Button>
                        </form>
                    )}
                </div>
            </div>
        </div>
    );
};
