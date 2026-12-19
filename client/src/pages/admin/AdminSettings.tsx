import { shopPages } from "../../lib/shopPages";
import { ProductImage } from "../../components/catalog/ProductImage";
import { Campaigns } from "../../components/admin/Campaigns";
import { messageFor } from "../../lib/studio";
import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BadgePercent, Save, Settings2, X } from "lucide-react";
import { apiClient } from "../../lib/axios";

interface SiteSettingsData {
    __v?: number;
    shopName?: string;
    ownerName?: string;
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
    "mt-1 w-full rounded-lg border border-[#d8cbbd] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#8d3a4c] focus:ring-2 focus:ring-[#8d3a4c]/10";
// Keep shop schedules in IST even when staff use a device in another time zone.
const indiaTime = (date: Date) => new Date(date.getTime() + 330 * 60_000).toISOString().slice(0, 16);
const today = () => indiaTime(new Date()).slice(0, 10);
const toLocalInput = (date?: string) => (date ? indiaTime(new Date(date)) : "");
const toIso = (date: string) => (date ? new Date(date + ":00+05:30").toISOString() : undefined);

export function AdminSettings() {
    const queryClient = useQueryClient();
    const settingsQuery = useQuery({
        queryKey: ["admin-site-settings"],
        queryFn: async () => (await apiClient.get("/v1/admin/site-settings")).data.data as SiteSettingsData,
    });
    const couponsQuery = useQuery({
        queryKey: ["admin-coupons"],
        queryFn: async () => (await apiClient.get("/v1/admin/coupons")).data.data as CouponData[],
    });
    const [draft, setSettings] = useState<SiteSettingsData | null>(null);
    const [couponCode, setCouponCode] = useState("");
    const [couponType, setCouponType] = useState<"percentage" | "fixed">("percentage");
    const [couponAmount, setCouponAmount] = useState("");
    const [couponMinimum, setCouponMinimum] = useState("0");
    const [couponLimit, setCouponLimit] = useState("");
    const [discountCap, setDiscountCap] = useState("");
    const [couponFrom, setCouponFrom] = useState(today());
    const [couponUntil, setCouponUntil] = useState(`${today().slice(0, 4)}-12-31`);
    const [notice, setNotice] = useState("");

    const [uploading, setUploading] = useState<"logo" | "portrait" | "hero" | null>(null);
    const [uploadMessage, setUploadMessage] = useState("");
    const settings = draft ?? settingsQuery.data;

    const mutation = useMutation({
        mutationFn: async ({ method, path, body }: { method: "put" | "post"; path: string; body: unknown }) =>
            apiClient[method](path, body),
        onSuccess: async (response, { path }) => {
            if (path === "/v1/admin/site-settings") {
                queryClient.setQueryData(["admin-site-settings"], response.data.data);
                setSettings(null);
                setUploadMessage("");
            }
            setNotice("Changes saved successfully.");
            await Promise.all(
                ["admin-site-settings", "admin-coupons", "storefront-content"].map((key) =>
                    queryClient.invalidateQueries({ queryKey: [key] }),
                ),
            );
        },
        onError: (error: unknown) =>
            setNotice(messageFor(error, "Could not save. Check the dates and values, then try again.")),
    });

    const saveSettings = (event: FormEvent) => {
        event.preventDefault();
        if (!settings || uploading) return;
        setNotice("");
        mutation.mutate({
            method: "put",
            path: "/v1/admin/site-settings",
            body: {
                expectedVersion: settings.__v ?? 0,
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

    const createCoupon = (event: FormEvent) => {
        event.preventDefault();
        setNotice("");
        const amount = Number(couponAmount);
        const minimumPaise = Math.round(Number(couponMinimum) * 100);
        if (
            !couponCode.trim() ||
            !Number.isFinite(amount) ||
            amount <= 0 ||
            !couponFrom ||
            !couponUntil ||
            couponFrom > couponUntil
        ) {
            setNotice("Enter a code, valid discount and date range.");
            return;
        }
        const body = {
            code: couponCode.trim().toUpperCase(),
            discountType: couponType,
            ...(couponType === "percentage"
                ? { discountPercent: amount }
                : { discountPaise: Math.round(amount * 100) }),
            minimumSubtotalPaise: minimumPaise,
            ...(couponLimit ? { maxRedemptions: Number(couponLimit) } : {}),
            ...(couponType === "percentage" && discountCap
                ? { maximumDiscountPaise: Math.round(Number(discountCap) * 100) }
                : {}),
            validFrom: new Date(`${couponFrom}T00:00:00+05:30`).toISOString(),
            validUntil: new Date(Date.parse(`${couponUntil}T00:00:00+05:30`) + 86400000).toISOString(),
        };
        mutation.mutate(
            { method: "post", path: "/v1/admin/coupons", body },
            {
                onSuccess: () => {
                    setCouponCode("");
                    setCouponAmount("");
                    setCouponLimit("");
                    setDiscountCap("");
                    setCouponMinimum("0");
                },
            },
        );
    };

    const updateSettings = (patch: Partial<SiteSettingsData>) =>
        setSettings((current) => (settings ? { ...(current ?? settings), ...patch } : null));

    async function uploadShopImage(file: File, kind: "logo" | "portrait" | "hero") {
        if (
            !file.size ||
            file.size > 10 * 1024 * 1024 ||
            !["image/jpeg", "image/png", "image/webp"].includes(file.type)
        ) {
            setUploadMessage("Choose a JPG, PNG or WebP image up to 10 MB.");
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
        setSettings(settings ? { ...settings, offerBanner: { ...settings.offerBanner, ...patch } } : null);

    if (settingsQuery.isLoading)
        return <p className="py-16 text-center text-[#766a5e]">Loading shop settings…</p>;
    if (!settings)
        return (
            <div className="rounded-2xl border border-[#e5dace] bg-white p-8 text-center">
                <p className="font-serif text-2xl">Settings unavailable</p>
                <p className="mt-2 text-sm text-[#766a5e]">Reload this page to try again.</p>
            </div>
        );

    return (
        <div className="mx-auto max-w-5xl space-y-6 text-[#29231f]">
            <div>
                <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#8c624a]">
                    Shop website
                </p>
                <h1 className="mt-1 font-serif text-3xl sm:text-4xl">Shop settings</h1>
                <p className="mt-2 text-sm text-[#766a5e]">
                    Edit your storefront and checkout. All schedules use Indian Standard Time.
                </p>
            </div>
            {(notice || uploadMessage) && (
                <p
                    role="status"
                    className="sticky top-16 z-20 flex items-center justify-between gap-2 rounded-xl bg-[#f3eadc] ps-4 text-sm text-[#5e4534] shadow-sm"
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
                        <section className="rounded-2xl border bg-white p-5 grid gap-4 sm:grid-cols-2">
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
                                <p className="mb-4 text-sm text-stone-600">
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
                                            onChange={(e) => updateSettings({ ownerName: e.target.value })}
                                            placeholder="Enter the owner’s name"
                                        />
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
                                        Manager photo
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
                                        <span className="text-xs text-stone-600">
                                            Choose a clear portrait up to 10 MB. The full photo will be
                                            visible.
                                        </span>
                                    </label>
                                    {settings.managerPhotoUrl && (
                                        <div className="flex gap-3 items-center sm:col-span-2">
                                            <ProductImage
                                                src={settings.managerPhotoUrl}
                                                alt="Manager photo preview"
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
                        <section className="rounded-2xl border border-[#e5dace] bg-white p-5 shadow-sm sm:p-7">
                            <div className="mb-5 flex items-center gap-2">
                                <Settings2 className="h-5 w-5 text-[#7c2638]" />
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
                        <section className="rounded-2xl border border-[#e5dace] bg-white p-5 shadow-sm sm:p-7">
                            <div className="mb-4 flex items-center justify-between gap-3">
                                <div>
                                    <h2 className="font-serif text-xl">Announcement banner</h2>
                                    <p className="mt-1 text-xs text-[#766a5e]">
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
                                        className="h-4 w-4 accent-[#7c2638]"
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
                        <summary>Payments, delivery & processing time</summary>
                        <section className="rounded-2xl border border-[#e5dace] bg-white p-5 shadow-sm sm:p-7">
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
                                                    flatDeliveryChargePaise: Math.round(
                                                        Number(event.target.value) * 100,
                                                    ),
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
                                                    weightRatePaisePerKg: Math.round(
                                                        Number(event.target.value) * 100,
                                                    ),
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
                                                minimumDeliveryChargePaise: Math.round(
                                                    Number(event.target.value) * 100,
                                                ),
                                            })
                                        }
                                    />
                                </label>
                                <label className="text-sm">
                                    Maximum delivery charge (₹, optional)
                                    <input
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
                                                        : Math.round(Number(event.target.value) * 100),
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
                    <button
                        disabled={mutation.isPending || !!uploading}
                        className="inline-flex h-11 items-center gap-2 rounded-full bg-[#7c2638] px-6 text-sm font-semibold text-white hover:bg-[#64202f] disabled:opacity-60"
                    >
                        <Save className="h-4 w-4" />
                        Save website settings
                    </button>
                </fieldset>
            </form>
            <details className="settings-group">
                <summary>Checkout coupons</summary>
                <section className="rounded-2xl border border-[#e5dace] bg-white p-5 shadow-sm sm:p-7">
                    <div className="mb-5 flex items-center gap-2">
                        <BadgePercent className="h-5 w-5 text-[#7c2638]" />
                        <div>
                            <h2 className="font-serif text-xl">Coupon codes</h2>
                            <p className="mt-1 text-xs text-[#766a5e]">
                                Expired and inactive codes are omitted from the storefront.
                            </p>
                        </div>
                    </div>
                    <form
                        onSubmit={createCoupon}
                        className="grid gap-4 rounded-xl bg-[#f7f2e9] p-4 sm:grid-cols-2 lg:grid-cols-3"
                    >
                        <label className="text-sm">
                            Code
                            <input
                                className={inputClass}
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
                                min={1}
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
                        <button
                            disabled={mutation.isPending}
                            className="rounded-lg bg-[#7c2638] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-60 sm:col-span-2 lg:col-span-3 lg:justify-self-start"
                        >
                            Create coupon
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
                    ) : couponsQuery.isPending ? (
                        <p>Loading coupons…</p>
                    ) : couponsQuery.data?.length ? (
                        <div className="mt-5 divide-y divide-[#eee6dc]">
                            {couponsQuery.data.map((coupon) => (
                                <div
                                    key={coupon._id}
                                    className="flex flex-wrap items-center justify-between gap-3 py-4"
                                >
                                    <div>
                                        <p className="font-semibold wrap-anywhere">
                                            {coupon.code}{" "}
                                            <span className="ml-2 rounded-full bg-[#eee9e2] px-2 py-0.5 text-[11px] font-normal text-[#766a5e]">
                                                {couponStatus(coupon)}
                                            </span>
                                        </p>
                                        <p className="mt-1 text-xs text-[#766a5e]">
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
                                    <button
                                        disabled={mutation.isPending}
                                        onClick={() =>
                                            mutation.mutate({
                                                method: "put",
                                                path: `/v1/admin/coupons/${coupon._id}`,
                                                body: { isActive: !coupon.isActive },
                                            })
                                        }
                                        className="rounded-lg border border-[#d8cbbd] px-3 py-2 text-xs font-semibold text-[#5c4e42]"
                                    >
                                        {coupon.isActive ? "Deactivate" : "Activate"}
                                    </button>
                                </div>
                            ))}
                        </div>
                    ) : (
                        <p className="mt-5 rounded-xl border border-dashed border-[#d5c7b8] px-4 py-6 text-center text-sm text-[#766a5e]">
                            No coupon codes created yet.
                        </p>
                    )}
                </section>
            </details>
            <Campaigns />
        </div>
    );
}
