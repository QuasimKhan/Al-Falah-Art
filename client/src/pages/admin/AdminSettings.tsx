import {FeeFields} from '../../components/admin/CommerceFields';
import { mayDiscard, useDraftGuard } from "../../components/admin/useDraftGuard";
import { refreshViews } from "../../lib/refresh";
import { useAdminList } from "../../components/admin/useAdminList";
import { rupeesToPaise } from "../../lib/paise.js";
import { shopPages } from "../../lib/shopPages";
import { ProductImage } from "../../components/catalog/ProductImage";
import { useCatalogSave } from "../../components/admin/useCatalogSave";
import { Campaigns } from "../../components/admin/Campaigns";
import { messageFor } from "../../lib/studio";
import { useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BadgePercent, Save, Settings2, X } from "lucide-react";
import { apiClient } from "../../lib/axios";

interface SiteSettingsData {
    _id: string;
    __v: number;
    shopName?: string;
    ownerName?: string;
    ownerIsFounder?: boolean;
    ownerExperienceYears?: number | null;
    editorName?: string;
    shopHours?: string;
    aboutText?: string;
    grievanceOfficer?: string;
    grievanceEmail?: string;
    privacyPolicy?: string;
    termsPolicy?: string;
    shippingPolicy?: string;
    refundPolicy?: string;
    heroImageUrl?: string;
    managerName?: string;
    managerPhotoUrl?: string;
    shopEmail?: string;
    shopLogoUrl?: string;
    tagline?: string;
    gstNumber?: string;
    processingDays?: number;
    deliveryDays?: number;
    feeConfig?:import('../../../../shared/print').FeeConfig;
    autoPublishVerified?:boolean;
    advancePaymentPercent: number;
    deliveryChargeMode: "flat" | "weight";
    flatDeliveryChargePaise: number;
    weightRatePaisePerKg?: number;
    minimumDeliveryChargePaise: number;
    maximumDeliveryChargePaise?: number;
    heroTitle?: string;
    heroSummary?: string;
    shopPhone?: string;
    shopAddress?: string;
    offerBanner: {
        isEnabled: boolean;
        text?: string;
        startsAt?: string;
        endsAt?: string;
        couponCode?: string;
    };
}
interface CouponData {
    __v: number;
    _id: string;
    code: string;
    discountType: "percentage" | "fixed";
    discountPercent?: number;
    discountPaise?: number;
    minimumSubtotalPaise: number;
    maxRedemptions?: number;
    redemptionCount: number;
    maximumDiscountPaise?: number;
    validFrom: string;
    validUntil: string;
    isActive: boolean;
}

function couponStatus(coupon: CouponData) {
    if (!coupon.isActive) return "Inactive";
    const now = Date.now();
    if (Date.parse(coupon.validUntil) <= now) return "Expired";
    if (Date.parse(coupon.validFrom) > now) return "Scheduled";
    if (coupon.maxRedemptions && coupon.redemptionCount >= coupon.maxRedemptions) return "Fully used";
    return "Active";
}

const inputClass =
    "mt-1 w-full rounded-lg border border-border bg-white px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/10";
// Keep shop schedules in IST even when staff use a device in another time zone.
const indiaTime = (date: Date) => new Date(date.getTime() + 330 * 60_000).toISOString().slice(0, 16);
const today = () => indiaTime(new Date()).slice(0, 10);
const toLocalInput = (date?: string) => (date ? indiaTime(new Date(date)) : "");
const toIso = (date: string) => (date ? new Date(date + ":00+05:30").toISOString() : undefined);

export function AdminSettings() {
    const catalogSave = useCatalogSave();
    const queryClient = useQueryClient();
    const settingsQuery = useQuery({
        queryKey: ["admin-site-settings"],
        queryFn: async () => (await apiClient.get("/v1/admin/site-settings")).data.data as SiteSettingsData,
    });
    const couponsQuery = useAdminList<CouponData>("admin-coupons", "/v1/admin/coupons");
    const [original, setOriginal] = useState<SiteSettingsData | null>(null);
    const [draft, setSettings] = useState<SiteSettingsData | null>(null);
    const [couponDirty, setCouponDirty] = useState(false);
    useDraftGuard(Boolean(draft) || couponDirty);
    const [editing, setEditing] = useState<CouponData>();
    const [couponCode, setCouponCode] = useState("");
    const [couponType, setCouponType] = useState<"percentage" | "fixed">("percentage");
    const [couponAmount, setCouponAmount] = useState("");
    const [couponMinimum, setCouponMinimum] = useState("0");
    const [couponLimit, setCouponLimit] = useState("");
    const [discountCap, setDiscountCap] = useState("");
    const [couponFrom, setCouponFrom] = useState(today());
    const [couponUntil, setCouponUntil] = useState(`${today().slice(0, 4)}-12-31`);
    const changingCoupon = useRef(false);
    const [notice, setNotice] = useState("");
    const deliveryLimit = useRef<HTMLInputElement>(null);

    const [uploading, setUploading] = useState<"logo" | "portrait" | "hero" | null>(null);
    const [uploadMessage, setUploadMessage] = useState("");
    const settings = draft ?? settingsQuery.data;
    const invalidLimits = settings?.maximumDeliveryChargePaise != null &&
        settings.maximumDeliveryChargePaise < settings.minimumDeliveryChargePaise;

    const mutation = useMutation({
        mutationFn: async ({ method, path, body, coupon }: {
            method: "put" | "post"; path: string; body: object; coupon?: CouponData;
        }) => {
            if (path === "/v1/admin/site-settings") {
                const base = original ?? settingsQuery.data;
                if (!base) throw Error("Reload settings before saving.");
                const { record, message } = await catalogSave.save(path, base, body);
                return { data: { data: record, message } };
            }
            if (coupon) {
                const { record, message } = await catalogSave.save(path, coupon, body);
                return { data: { data: record, message } };
            }
            return apiClient[method](path, body);
        },
        onSuccess: async (response, { path }) => {
            if (path === "/v1/admin/site-settings") {
                queryClient.setQueryData(["admin-site-settings"], response.data.data);
                setOriginal(null);
                setSettings(null);
                setUploadMessage("");
            }
            setNotice(response.data.message || "Changes saved successfully.");
            await refreshViews(queryClient, "settings");
        },
        onError: (error: unknown) =>
            setNotice(messageFor(error, "Could not save. Check the dates and values, then try again.")),
    });

    const saveSettings = (event: FormEvent) => {
        event.preventDefault();
        if (!settings || uploading || mutation.isPending || invalidLimits) return;
        if ([settings.flatDeliveryChargePaise, settings.minimumDeliveryChargePaise,
            settings.weightRatePaisePerKg, settings.maximumDeliveryChargePaise]
            .some(value => value != null && (!Number.isSafeInteger(value) || value < 0))) {
            setNotice("Enter valid delivery charges.");
            return;
        }
        setNotice("");
        mutation.mutate({
            method: "put",
            path: "/v1/admin/site-settings",
            body: {
                feeConfig:settings.feeConfig,autoPublishVerified:settings.autoPublishVerified,
                advancePaymentPercent: Number(settings.advancePaymentPercent),
                deliveryChargeMode: settings.deliveryChargeMode,
                flatDeliveryChargePaise: Math.round(Number(settings.flatDeliveryChargePaise)),
                minimumDeliveryChargePaise: Math.round(Number(settings.minimumDeliveryChargePaise)),
                ...(settings.weightRatePaisePerKg !== undefined || settings.deliveryChargeMode === "weight"
                    ? { weightRatePaisePerKg: Math.round(Number(settings.weightRatePaisePerKg ?? 0)) }
                    : {}),
                maximumDeliveryChargePaise:
                    settings.maximumDeliveryChargePaise === undefined
                        ? null
                        : Math.round(Number(settings.maximumDeliveryChargePaise)),
                heroTitle: settings.heroTitle || "",
                heroSummary: settings.heroSummary || "",
                shopName: settings.shopName || "Al Falah Art",
                ownerName: settings.ownerName || "",
                ownerIsFounder: Boolean(settings.ownerIsFounder),
                ownerExperienceYears: settings.ownerExperienceYears ?? null,
                editorName: settings.editorName || "",
                shopHours: settings.shopHours || "",
                aboutText: settings.aboutText || "",
                grievanceOfficer: settings.grievanceOfficer || "",
                grievanceEmail: settings.grievanceEmail || "",
                privacyPolicy: settings.privacyPolicy || "",
                termsPolicy: settings.termsPolicy || "",
                shippingPolicy: settings.shippingPolicy || "",
                refundPolicy: settings.refundPolicy || "",
                heroImageUrl: settings.heroImageUrl || "",
                managerName: settings.managerName || "",
                managerPhotoUrl: settings.managerPhotoUrl || "",
                shopEmail: settings.shopEmail || "",
                shopLogoUrl: settings.shopLogoUrl || "",
                gstNumber: settings.gstNumber || "",
                tagline: settings.tagline || "",
                processingDays: settings.processingDays ?? 3,
                deliveryDays: settings.deliveryDays ?? 2,
                shopPhone: settings.shopPhone || "",
                shopAddress: settings.shopAddress || "",
                offerBanner: {
                    isEnabled: settings.offerBanner.isEnabled,
                    text: settings.offerBanner.text || "",
                    couponCode: settings.offerBanner.couponCode || "",
                    startsAt: settings.offerBanner.startsAt || null,
                    endsAt: settings.offerBanner.endsAt || null,
                },
            },
        });
    };

    const editCoupon = (coupon?: CouponData, saved = false) => {
        if (!saved && !mayDiscard(couponDirty)) return;
        setCouponDirty(false);
        if (coupon) setNotice("");
        setEditing(coupon);
        setCouponType(coupon?.discountType ?? "percentage");
        setCouponCode(coupon?.code ?? "");
        setCouponAmount(coupon ? String(coupon.discountType === "fixed" ?
            (coupon.discountPaise ?? 0) / 100 : coupon.discountPercent) : "");
        setCouponMinimum(String((coupon?.minimumSubtotalPaise ?? 0) / 100));
        setCouponLimit(String(coupon?.maxRedemptions ?? ""));
        setDiscountCap(coupon?.maximumDiscountPaise ? String(coupon.maximumDiscountPaise / 100) : "");
        setCouponFrom(coupon ? toLocalInput(coupon.validFrom).slice(0, 10) : today());
        setCouponUntil(coupon ? indiaTime(new Date(Date.parse(coupon.validUntil) - 1)).slice(0, 10) : today().slice(0, 4) + "-12-31");
        document.getElementById("coupon-discount")?.focus();
    };
    const createCoupon = (event: FormEvent) => {
        event.preventDefault();
        setNotice("");
        if (mutation.isPending) return;
        const amount = Number(couponAmount);
        const minimumPaise = rupeesToPaise(Number(couponMinimum));
        if (
            !couponCode.trim() ||
            !Number.isSafeInteger(minimumPaise) ||
            !Number.isSafeInteger(rupeesToPaise(amount)) ||
            (couponType === "percentage" && Boolean(discountCap) && !Number.isSafeInteger(rupeesToPaise(Number(discountCap)))) ||
            (couponType === "percentage" && amount > 100) ||
            (couponLimit !== "" && (!Number.isSafeInteger(Number(couponLimit)) ||
                Number(couponLimit) < Math.max(1, editing?.redemptionCount ?? 0))) ||
            amount <= 0 ||
            !couponFrom ||
            !couponUntil ||
            couponFrom > couponUntil
        ) {
            setNotice("Enter a code, valid discount and date range.");
            return;
        }
        if (editing && editing.discountType !== couponType &&
            !confirm("Change discount type for " + editing.code + "? Only future redemptions will use these terms.")) return;
        const body = {
            code: couponCode.trim().toUpperCase(),
            discountType: couponType,
            ...(couponType === "percentage"
                ? { discountPercent: amount }
                : { discountPaise: rupeesToPaise(amount) }),
            minimumSubtotalPaise: minimumPaise,
            maxRedemptions: couponLimit ? Number(couponLimit) : editing ? null : undefined,
            maximumDiscountPaise: couponType === "percentage" && discountCap
                ? rupeesToPaise(Number(discountCap)) : editing ? null : undefined,
            validFrom: editing && toLocalInput(editing.validFrom).startsWith(couponFrom) ?
                editing.validFrom : new Date(couponFrom + "T00:00:00+05:30").toISOString(),
            validUntil: editing && indiaTime(new Date(Date.parse(editing.validUntil) - 1)).startsWith(couponUntil) ?
                editing.validUntil : new Date(Date.parse(couponUntil + "T00:00:00+05:30") + 86400000).toISOString(),
        };
        mutation.mutate(editing
            ? { method: "put", path: "/v1/admin/coupons/" + editing._id, coupon: editing, body }
            : { method: "post", path: "/v1/admin/coupons", body },
            { onSuccess: () => editCoupon(undefined, true) });
    };

    const updateSettings = (patch: Partial<SiteSettingsData>) => {
        if (!settings) return;
        setOriginal(current => current ?? settings);
        setSettings(current => ({ ...(current ?? settings), ...patch }));
    };

    async function uploadShopImage(file: File, kind: "logo" | "portrait" | "hero") {
        if (
            !file.size ||
            file.size > 10 * 1024 * 1024 ||
            !["image/jpeg", "image/png", "image/webp"].includes(file.type)
        ) {
            setUploadMessage("Choose a JPG, PNG or WebP image up to 10 MiB.");
            return;
        }
        const body = new FormData();
        body.append("image", file);
        setUploading(kind);
        setNotice("");
        setUploadMessage("Uploading image…");
        try {
            const { data } = await apiClient.post("/v1/admin/catalog/uploads", body);
            updateSettings(
                kind === "logo"
                    ? { shopLogoUrl: data.data.imageUrl }
                    : kind === "hero"
                      ? { heroImageUrl: data.data.imageUrl }
                      : { managerPhotoUrl: data.data.imageUrl },
            );
            setUploadMessage("Image ready. Save website settings to publish it.");
        } catch (error) {
            setUploadMessage(messageFor(error, "Upload failed. Try a different photo or retry."));
        } finally {
            setUploading(null);
        }
    }
    const updateBanner = (patch: Partial<SiteSettingsData["offerBanner"]>) =>
        settings && updateSettings({ offerBanner: { ...settings.offerBanner, ...patch } });

    if (settingsQuery.isLoading)
        return <p className="py-16 text-center text-muted-foreground">Loading shop settings…</p>;
    if (!settings)
        return (
            <div className="rounded-lg border border-border bg-white p-8 text-center">
                <p className="font-serif text-2xl">Settings unavailable</p>
                <p className="mt-2 text-sm text-muted-foreground">Reload this page to try again.</p>
            </div>
        );

    return (
        <div className="mx-auto max-w-5xl space-y-6 text-foreground">
            {catalogSave.dialog}
            <div>
                <p className="text-xs font-semibold uppercase tracking-[0.22em] text-warning">
                    Shop website
                </p>
                <h1 className="mt-1 font-serif text-3xl sm:text-4xl">Shop settings</h1>
                <p className="mt-2 text-sm text-muted-foreground">
                    Edit your storefront and checkout. All schedules use Indian Standard Time.
                </p>
            </div>
            {(notice || uploadMessage) && (
                <p
                    role="status"
                    className="sticky top-16 z-(--layer-sticky) flex items-center justify-between gap-2 rounded-xl bg-secondary ps-4 text-sm text-muted-foreground shadow-sm"
                >
                    <span className="py-2">{notice || uploadMessage}</span>
                    <button
                        type="button"
                        aria-label="Dismiss message"
                        className="p-3"
                        onClick={() => {
                            setNotice("");
                            setUploadMessage("");
                        }}
                    >
                        <X size={18} />
                    </button>
                </p>
            )}
            <form
                onInvalidCapture={(e) => {
                    const group = (e.target as HTMLElement).closest("details");
                    if (group) group.open = true;
                }}
                onSubmit={saveSettings}
            >
                <fieldset disabled={mutation.isPending} className="min-w-0 space-y-5">
                    <details className="settings-group">
                        <summary>Shop details & About us</summary>
                        <section className="rounded-lg border bg-white p-5 grid gap-4 sm:grid-cols-2">
                            {(
                                [
                                    ["shopName", "Shop name"],
                                    ["shopEmail", "Public shop email"],
                                    ["shopPhone", "Shop phone"],
                                    ["shopAddress", "Shop address"],
                                    ["shopHours", "Opening hours"],
                                    ["grievanceOfficer", "Grievance officer name"],
                                    ["grievanceEmail", "Grievance email"],
                                    ["tagline", "Tagline"],
                                    ["gstNumber", "GST number"],
                                ] as const
                            ).map(([key, label]) => (
                                <label key={key}>
                                    {label}
                                    <input
                                        dir="auto"
                                        className={inputClass}
                                        type={key.endsWith("Email") ? "email" : "text"}
                                        placeholder={label}
                                        value={settings[key] ?? ""}
                                        onChange={(e) => updateSettings({ [key]: e.target.value })}
                                    />
                                </label>
                            ))}
                            <label>
                                Shop logo
                                <input
                                    type="file"
                                    accept="image/jpeg,image/png,image/webp"
                                    className={inputClass}
                                    disabled={!!uploading || mutation.isPending}
                                    onChange={(e) => {
                                        const file = e.currentTarget.files?.[0];
                                        e.currentTarget.value = "";
                                        if (file) void uploadShopImage(file, "logo");
                                    }}
                                />
                            </label>
                            {settings.shopLogoUrl && (
                                <div className="flex items-center gap-3">
                                    <ProductImage
                                        src={settings.shopLogoUrl}
                                        alt="Shop logo"
                                        className="h-20 w-32 max-w-full object-contain"
                                    />
                                    <button
                                        className="min-h-11 text-sm underline"
                                        type="button"
                                        onClick={() => updateSettings({ shopLogoUrl: "" })}
                                    >
                                        Remove logo
                                    </button>
                                </div>
                            )}
                            <fieldset className="sm:col-span-2 border-y py-5 min-w-0">
                                <legend className="font-serif text-xl font-semibold">About us & team</legend>
                                <p className="mb-4 text-sm text-muted-foreground">
                                    These details are public. Leave any field blank to hide it. The owner’s
                                    name also appears on receipts and emails.
                                </p>
                                <div className="grid gap-4 sm:grid-cols-2">
                                    <label>
                                        Owner name
                                        <input
                                            dir="auto"
                                            maxLength={80}
                                            className={inputClass}
                                            value={settings.ownerName ?? ""}
                                            onChange={(e) => updateSettings({ ownerName: e.target.value, ownerIsFounder: false })}
                                            placeholder="Enter the owner’s name"
                                        />
                                    </label>
                                    <label className="flex items-center gap-2">
                                        <input type="checkbox" checked={Boolean(settings.ownerIsFounder)}
                                            disabled={!settings.ownerName?.trim()}
                                            onChange={e => updateSettings({ ownerIsFounder: e.target.checked })} />
                                        I’ve verified that the named owner founded the studio
                                    </label>
                                    <label>
                                        Years of printing experience
                                        <input
                                            type="number"
                                            min={0}
                                            max={100}
                                            step={1}
                                            inputMode="numeric"
                                            className={inputClass}
                                            value={settings.ownerExperienceYears ?? ""}
                                            onChange={(e) =>
                                                updateSettings({
                                                    ownerExperienceYears:
                                                        e.target.value === "" ? null : Number(e.target.value),
                                                })
                                            }
                                        />
                                    </label>
                                    <label>
                                        Manager name
                                        <input
                                            dir="auto"
                                            maxLength={80}
                                            className={inputClass}
                                            value={settings.managerName ?? ""}
                                            onChange={(e) => updateSettings({ managerName: e.target.value })}
                                        />
                                    </label>
                                    <label>
                                        Editor name
                                        <input
                                            dir="auto"
                                            className={inputClass}
                                            maxLength={80}
                                            value={settings.editorName ?? ""}
                                            onChange={(e) => updateSettings({ editorName: e.target.value })}
                                        />
                                    </label>
                                    <label className="sm:col-span-2">
                                        About the studio
                                        <textarea
                                            dir="auto"
                                            rows={4}
                                            maxLength={2000}
                                            className={inputClass}
                                            value={settings.aboutText ?? ""}
                                            placeholder={shopPages[0].copy}
                                            onChange={(e) => updateSettings({ aboutText: e.target.value })}
                                        />
                                    </label>
                                    <label>
                                        Studio portrait
                                        <input
                                            type="file"
                                            accept="image/jpeg,image/png,image/webp"
                                            className={inputClass}
                                            disabled={!!uploading || mutation.isPending}
                                            onChange={(e) => {
                                                const file = e.currentTarget.files?.[0];
                                                e.currentTarget.value = "";
                                                if (file) void uploadShopImage(file, "portrait");
                                            }}
                                        />
                                        <span className="text-xs text-muted-foreground">
                                            Choose a clear portrait up to 10 MiB. Enter a manager name for a manager’s photo.
                                            Leave it blank for the sole owner’s portrait.
                                        </span>
                                    </label>
                                    {settings.managerPhotoUrl && (
                                        <div className="flex gap-3 items-center sm:col-span-2">
                                            <ProductImage
                                                src={settings.managerPhotoUrl}
                                                alt="Studio portrait preview"
                                                className="h-36 w-32 rounded-lg"
                                            />
                                            <button
                                                type="button"
                                                className="secondary"
                                                disabled={!!uploading || mutation.isPending}
                                                onClick={() => {
                                                    updateSettings({ managerPhotoUrl: "" });
                                                    setUploadMessage(
                                                        "Save website settings to remove the photo.",
                                                    );
                                                }}
                                            >
                                                Remove photo
                                            </button>
                                        </div>
                                    )}
                                </div>
                            </fieldset>
                        </section>
                    </details>
                    <details className="settings-group">
                        <summary>Homepage & announcement</summary>
                        <section className="rounded-lg border border-border bg-white p-5 sm:p-7">
                            <div className="mb-5 flex items-center gap-2">
                                <Settings2 className="h-5 w-5 text-primary" />
                                <h2 className="font-serif text-xl">Homepage</h2>
                            </div>
                            <div className="grid gap-4 sm:grid-cols-2">
                                <label className="text-sm sm:col-span-2">
                                    Hero heading
                                    <input
                                        className={inputClass}
                                        value={settings.heroTitle || ""}
                                        onChange={(event) =>
                                            updateSettings({ heroTitle: event.target.value })
                                        }
                                        maxLength={160}
                                    />
                                </label>
                                <label className="text-sm sm:col-span-2">
                                    Hero message
                                    <textarea
                                        className={inputClass}
                                        rows={3}
                                        value={settings.heroSummary || ""}
                                        onChange={(event) =>
                                            updateSettings({ heroSummary: event.target.value })
                                        }
                                        maxLength={500}
                                    />
                                </label>
                                <label>
                                    Homepage photo
                                    <input
                                        type="file"
                                        accept="image/jpeg,image/png,image/webp"
                                        className={inputClass}
                                        disabled={!!uploading || mutation.isPending}
                                        onChange={(e) => {
                                            const file = e.currentTarget.files?.[0];
                                            e.currentTarget.value = "";
                                            if (file) void uploadShopImage(file, "hero");
                                        }}
                                    />
                                </label>
                                {settings.heroImageUrl && (
                                    <div>
                                        <ProductImage
                                            src={settings.heroImageUrl}
                                            alt="Homepage preview"
                                            className="h-28 rounded-lg"
                                        />
                                        <button
                                            type="button"
                                            className="secondary"
                                            onClick={() => updateSettings({ heroImageUrl: "" })}
                                        >
                                            Use default photo
                                        </button>
                                    </div>
                                )}
                            </div>
                        </section>
                        <section className="rounded-lg border border-border bg-white p-5 sm:p-7">
                            <div className="mb-4 flex items-center justify-between gap-3">
                                <div>
                                    <h2 className="font-serif text-xl">Announcement banner</h2>
                                    <p className="mt-1 text-xs text-muted-foreground">
                                        Turn the announcement strip on or off.
                                    </p>
                                </div>
                                <label className="inline-flex items-center gap-2 text-sm">
                                    <input
                                        type="checkbox"
                                        checked={settings.offerBanner.isEnabled}
                                        onChange={(event) =>
                                            updateBanner({ isEnabled: event.target.checked })
                                        }
                                        className="h-4 w-4 accent-primary"
                                    />
                                    Enabled
                                </label>
                            </div>
                            <div className="grid gap-4 sm:grid-cols-2">
                                <label className="text-sm sm:col-span-2">
                                    Banner text
                                    <input
                                        className={inputClass}
                                        value={settings.offerBanner.text || ""}
                                        onChange={(event) => updateBanner({ text: event.target.value })}
                                        maxLength={300}
                                    />
                                </label>
                                <label className="text-sm">
                                    Coupon code (optional)
                                    <input
                                        className={inputClass}
                                        value={settings.offerBanner.couponCode || ""}
                                        onChange={(event) =>
                                            updateBanner({ couponCode: event.target.value.toUpperCase() })
                                        }
                                    />
                                </label>
                                <div className="grid sm:grid-cols-2 gap-3">
                                    <label className="text-sm">
                                        Starts
                                        <input
                                            className={inputClass}
                                            type="datetime-local"
                                            value={toLocalInput(settings.offerBanner.startsAt)}
                                            onChange={(event) =>
                                                updateBanner({ startsAt: toIso(event.target.value) })
                                            }
                                        />
                                    </label>
                                    <label className="text-sm">
                                        Ends
                                        <input
                                            className={inputClass}
                                            type="datetime-local"
                                            value={toLocalInput(settings.offerBanner.endsAt)}
                                            onChange={(event) =>
                                                updateBanner({ endsAt: toIso(event.target.value) })
                                            }
                                        />
                                    </label>
                                </div>
                            </div>
                        </section>
                    </details>
                    <details className="settings-group">
                        <summary>Payments, delivery & processing time
                            {invalidLimits && <span className="ms-2 text-destructive">Check delivery limits</span>}
                        </summary>
                        <section className="rounded-lg border border-border bg-white p-5 sm:p-7">
                            <h2 className="font-serif text-xl">Payment & delivery defaults</h2>
                            <div className="mt-4 grid gap-4 sm:grid-cols-2">
                                {(["processingDays", "deliveryDays"] as const).map((key) => (
                                    <label key={key}>
                                        {key === "processingDays"
                                            ? "Usual processing days"
                                            : "Extra days for home delivery"}
                                        <input
                                            type="number"
                                            required
                                            min={0}
                                            max={365}
                                            className={inputClass}
                                            value={settings[key] ?? 0}
                                            onChange={(e) =>
                                                updateSettings({ [key]: Number(e.target.value) })
                                            }
                                        />
                                    </label>
                                ))}
                                <FeeFields value={settings.feeConfig} onChange={feeConfig=>updateSettings({feeConfig})}/>
                                <label className="text-sm"><input type="checkbox" checked={!!settings.autoPublishVerified} onChange={e=>updateSettings({autoPublishVerified:e.target.checked})}/> Publish verified reviews automatically</label>
                                <label className="text-sm">
                                    Advance payment (%)
                                    <input
                                        className={inputClass}
                                        type="number"
                                        min="1"
                                        max="100"
                                        value={settings.advancePaymentPercent}
                                        onChange={(event) =>
                                            updateSettings({
                                                advancePaymentPercent: Number(event.target.value),
                                            })
                                        }
                                    />
                                </label>
                                <label className="text-sm">
                                    Delivery charge style
                                    <select
                                        className={inputClass}
                                        value={settings.deliveryChargeMode}
                                        onChange={(event) =>
                                            updateSettings({
                                                deliveryChargeMode: event.target.value as "flat" | "weight",
                                            })
                                        }
                                    >
                                        <option value="flat">One flat charge</option>
                                        <option value="weight">By package weight</option>
                                    </select>
                                </label>
                                {settings.deliveryChargeMode === "flat" ? (
                                    <label className="text-sm">
                                        Flat delivery charge (₹)
                                        <input
                                            className={inputClass}
                                            type="number"
                                            min="0"
                                            step="0.01"
                                            value={settings.flatDeliveryChargePaise / 100}
                                            onChange={(event) =>
                                                updateSettings({
                                                    flatDeliveryChargePaise: rupeesToPaise(Number(event.target.value)),
                                                })
                                            }
                                        />
                                    </label>
                                ) : (
                                    <label className="text-sm">
                                        Weight rate (₹ per kg)
                                        <input
                                            className={inputClass}
                                            type="number"
                                            min="0"
                                            step="0.01"
                                            value={(settings.weightRatePaisePerKg || 0) / 100}
                                            onChange={(event) =>
                                                updateSettings({
                                                    weightRatePaisePerKg: rupeesToPaise(Number(event.target.value)),
                                                })
                                            }
                                        />
                                    </label>
                                )}
                                <label className="text-sm">
                                    Minimum delivery charge (₹)
                                    <input
                                        className={inputClass}
                                        type="number"
                                        min="0"
                                        step="0.01"
                                        value={settings.minimumDeliveryChargePaise / 100}
                                        onChange={(event) =>
                                            updateSettings({
                                                minimumDeliveryChargePaise: rupeesToPaise(Number(event.target.value)),
                                            })
                                        }
                                    />
                                </label>
                                <label className="text-sm">
                                    Maximum delivery charge (₹, optional)
                                    {invalidLimits && <span id="limit-error" role="alert" className="block text-destructive">
                                        The maximum must be at least the minimum delivery charge.
                                    </span>}
                                    <input ref={deliveryLimit} aria-invalid={invalidLimits}
                                        aria-describedby={invalidLimits ? "limit-error" : undefined}
                                        className={inputClass}
                                        type="number"
                                        min="0"
                                        step="0.01"
                                        value={
                                            settings.maximumDeliveryChargePaise === undefined
                                                ? ""
                                                : settings.maximumDeliveryChargePaise / 100
                                        }
                                        onChange={(event) =>
                                            updateSettings({
                                                maximumDeliveryChargePaise:
                                                    event.target.value === ""
                                                        ? undefined
                                                        : rupeesToPaise(Number(event.target.value)),
                                            })
                                        }
                                    />
                                </label>
                            </div>
                        </section>
                    </details>
                    <details className="settings-group">
                        <summary>Policies & customer rights</summary>
                        <div className="grid gap-5 p-5 text-sm">
                            <p>
                                Review the standard wording with your adviser before publishing. Leave a field
                                empty to use the default text shown. Include your return arrangements, costs
                                and refund timelines.
                            </p>
                            {shopPages.slice(1).map((page) => (
                                <label key={page.field}>
                                    {page.title}
                                    <textarea
                                        dir="auto"
                                        rows={7}
                                        maxLength={8000}
                                        className={inputClass}
                                        value={settings[page.field] || ""}
                                        placeholder={page.copy}
                                        onChange={(e) => updateSettings({ [page.field]: e.target.value })}
                                    />
                                    <button
                                        className="mt-2 underline"
                                        type="button"
                                        onClick={() => {
                                            if (
                                                !settings[page.field] ||
                                                confirm("Replace this policy with the standard text?")
                                            )
                                                updateSettings({ [page.field]: page.copy });
                                        }}
                                    >
                                        Load standard text
                                    </button>
                                </label>
                            ))}
                        </div>
                    </details>
                    {invalidLimits && (
                        <button type="button" className="text-destructive underline" onClick={() => {
                            const input = deliveryLimit.current;
                            const group = input?.closest("details");
                            if (group) group.open = true;
                            input?.focus();
                        }}>
                            Fix the maximum delivery charge to save
                        </button>
                    )}
                    <button
                        disabled={mutation.isPending || !!uploading || invalidLimits}
                        data-dirty={Boolean(draft)}
                        className="save-bar inline-flex min-h-11 items-center gap-2 rounded-md bg-primary px-6 text-sm font-semibold text-white hover:bg-primary-hover disabled:opacity-60"
                    >
                        <Save className="h-4 w-4" />
                        {mutation.isPending && draft ? "Saving…" : "Save website settings"}
                    </button>
                </fieldset>
            </form>
            <details className="settings-group">
                <summary>Checkout coupons</summary>
                <section className="rounded-lg border border-border bg-white p-5 sm:p-7">
                    <div className="mb-5 flex items-center gap-2">
                        <BadgePercent className="h-5 w-5 text-primary" />
                        <div>
                            <h2 className="font-serif text-xl">Coupon codes</h2>
                            <p className="mt-1 text-xs text-muted-foreground">
                                Save the form to publish coupon edits. Activation changes take effect immediately.
                                Expired and inactive codes are omitted from the storefront.
                            </p>
                        </div>
                    </div>
                    <form
                        onChangeCapture={() => setCouponDirty(true)}
                        onSubmit={createCoupon}
                        className="grid gap-4 rounded-xl bg-secondary p-4 sm:grid-cols-2 lg:grid-cols-3"
                    >
                        <label className="text-sm">
                            Code
                            <input
                                className={inputClass}
                                readOnly={!!editing}
                                value={couponCode}
                                onChange={(event) => setCouponCode(event.target.value.toUpperCase())}
                                minLength={2}
                                maxLength={32}
                                pattern="[A-Z0-9_\-]+"
                                title="Use letters, digits, underscores or hyphens."
                                placeholder="EID15"
                                required
                            />
                        </label>
                        <label className="text-sm">
                            Discount style
                            <select
                                className={inputClass}
                                id="coupon-discount"
                                value={couponType}
                                onChange={(event) =>
                                    setCouponType(event.target.value as "percentage" | "fixed")
                                }
                            >
                                <option value="percentage">Percent off</option>
                                <option value="fixed">₹ off</option>
                            </select>
                        </label>
                        <label className="text-sm">
                            {couponType === "percentage" ? "Percent" : "Amount in rupees"}
                            <input
                                className={inputClass}
                                type="number"
                                min="0.01"
                                step="0.01"
                                max={couponType === "percentage" ? "100" : undefined}
                                value={couponAmount}
                                onChange={(event) => setCouponAmount(event.target.value)}
                                required
                            />
                        </label>
                        <label className="text-sm">
                            Minimum order (₹)
                            <input
                                className={inputClass}
                                type="number"
                                min="0"
                                step="0.01"
                                value={couponMinimum}
                                onChange={(event) => setCouponMinimum(event.target.value)}
                            />
                        </label>
                        <label className="text-sm">
                            Starts
                            <input
                                className={inputClass}
                                type="date"
                                value={couponFrom}
                                onChange={(event) => setCouponFrom(event.target.value)}
                                required
                            />
                        </label>
                        <label className="text-sm">
                            Expires
                            <input
                                className={inputClass}
                                type="date"
                                value={couponUntil}
                                onChange={(event) => setCouponUntil(event.target.value)}
                                required
                            />
                        </label>
                        <label className="text-sm">
                            Total uses (optional)
                            <input
                                type="number"
                                min={Math.max(1, editing?.redemptionCount ?? 0)}
                                step={1}
                                className={inputClass}
                                placeholder="Unlimited"
                                value={couponLimit}
                                onChange={(e) => setCouponLimit(e.target.value)}
                            />
                        </label>
                        {couponType === "percentage" && (
                            <label className="text-sm">
                                Maximum saving (₹, optional)
                                <input
                                    type="number"
                                    min={0.01}
                                    step={0.01}
                                    className={inputClass}
                                    placeholder="No cap"
                                    value={discountCap}
                                    onChange={(e) => setDiscountCap(e.target.value)}
                                />
                            </label>
                        )}
                        {editing && <div className="sm:col-span-2 lg:col-span-3">
                            <p aria-live="polite" className="text-sm">
                                {editing.code} · Current saving {editing.discountType === "fixed" ?
                                    "₹" + (editing.discountPaise ?? 0) / 100 : editing.discountPercent + "%" +
                                        (editing.maximumDiscountPaise ? " up to ₹" + editing.maximumDiscountPaise / 100 : "")}
                                {" → "}{couponType === "fixed" ? "₹" + couponAmount :
                                    couponAmount + "%" + (discountCap ? " up to ₹" + discountCap : "")}
                                {" · "}{editing.redemptionCount} already used
                            </p>
                            <button type="button" disabled={mutation.isPending} onClick={() => editCoupon()} className="underline py-2">
                                Cancel edit
                            </button>
                        </div>}
                        <button
                            disabled={mutation.isPending}
                            className="rounded-lg bg-primary px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-60 sm:col-span-2 lg:col-span-3 lg:justify-self-start"
                        >
                            {editing ? "Save coupon" : "Create coupon"}
                        </button>
                    </form>
                    {couponsQuery.isError ? (
                        <button
                            type="button"
                            className="underline py-3"
                            onClick={() => void couponsQuery.refetch()}
                        >
                            Could not load coupons. Retry
                        </button>
                    ) : couponsQuery.isLoading ? (
                        <p>Loading coupons…</p>
                    ) : couponsQuery.data?.length ? (
                        <div className="mt-5 divide-y divide-muted">
                            {couponsQuery.data.map((coupon) => (
                                <div
                                    key={coupon._id}
                                    className="flex flex-wrap items-center justify-between gap-3 py-4"
                                >
                                    <div>
                                        <p className="font-semibold wrap-anywhere">
                                            {coupon.code}{" "}
                                            <span className="ml-2 rounded-full bg-muted px-2 py-0.5 text-[11px] font-normal text-muted-foreground">
                                                {couponStatus(coupon)}
                                            </span>
                                        </p>
                                        <p className="mt-1 text-xs text-muted-foreground">
                                            {coupon.discountType === "percentage"
                                                ? `${coupon.discountPercent}% off`
                                                : `₹${((coupon.discountPaise || 0) / 100).toFixed(2)} off`}{" "}
                                            {coupon.maximumDiscountPaise
                                                ? "up to ₹" + coupon.maximumDiscountPaise / 100 + " "
                                                : ""}
                                            {coupon.minimumSubtotalPaise
                                                ? "· minimum ₹" + coupon.minimumSubtotalPaise / 100 + " "
                                                : ""}
                                            · {coupon.redemptionCount || 0}
                                            {coupon.maxRedemptions ? " of " + coupon.maxRedemptions : ""} used
                                            · ends{" "}
                                            {new Date(Date.parse(coupon.validUntil) - 1).toLocaleDateString(
                                                "en-IN",
                                                { timeZone: "Asia/Kolkata" },
                                            )}
                                        </p>
                                    </div>
                                    <button type="button" className="underline py-2" disabled={!!editing || mutation.isPending}
                                        onClick={() => editCoupon(coupon)}>Edit {coupon.code}</button>
                                    <button
                                        disabled={!!editing || mutation.isPending}
                                        type="button"
                                        onClick={() => {
                                            if (changingCoupon.current || mutation.isPending) return;
                                            if (coupon.isActive && !confirm("Deactivate " + coupon.code +
                                                "? Customers can no longer use this code on new orders, including quotes awaiting confirmation.")) return;
                                            changingCoupon.current = true;
                                            setNotice("");
                                            mutation.mutate({
                                                method: "put", path: `/v1/admin/coupons/${coupon._id}`,
                                                coupon, body: { isActive: !coupon.isActive },
                                            }, { onSettled: () => { changingCoupon.current = false; } });
                                        }}
                                        className="rounded-lg border border-border px-3 py-2 text-xs font-semibold text-muted-foreground"
                                    >
                                        {coupon.isActive ? "Deactivate" : "Activate"}
                                    </button>
                                </div>
                            ))}
                        </div>
                    ) : (
                        <p className="mt-5 rounded-xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
                            No coupon codes created yet.
                        </p>
                    )}
                    {!couponsQuery.isLoading && !couponsQuery.isError && couponsQuery.more}
                </section>
            </details>
            <Campaigns />
        </div>
    );
}
