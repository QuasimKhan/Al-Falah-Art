import { deliveryAddress } from "../../../shared/address.mjs";
import { isAxiosError } from "axios";
import { useLabels } from "../lib/labels";
import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "../lib/axios";
import { useAuthStore } from "../store/useAuthStore";
import { googleSignInUrl } from "../lib/auth";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import {
    Loader2,
    MapPin,
    Phone,
    User,
    Plus,
    CheckCircle2,
    AlertCircle,
    Package,
    Sparkles,
    Home,
    ShieldCheck,
} from "lucide-react";

const emptyAddress = {
    recipientName: "",
    phone: "",
    addressLine1: "",
    addressLine2: "",
    city: "",
    state: "",
    postalCode: "",
    country: "India",
    isDefault: false,
};

interface SavedAddress {
    _id: string;
    recipientName: string;
    phone: string;
    addressLine1: string;
    addressLine2?: string;
    city: string;
    state?: string;
    postalCode: string;
    country: string;
    isDefault?: boolean;
}

export function CustomerProfile() {
    const tr = useLabels();
    const {
        user,
        isAuthenticated: authenticated,
        session,
        isLoading: authLoading,
    } = useAuthStore();
    const queryClient = useQueryClient();
    const [address, setAddress] = useState(emptyAddress);
    const [issues, setIssues] = useState<Record<string, string>>({});
    const showIssues = (errors: Record<string, string>) => {
        setIssues(errors);
        requestAnimationFrame(() => document.querySelector<HTMLInputElement>("input[name][aria-invalid=true]")?.focus());
    };
    const fieldProps = (name: string) => ({
        name, dir: ["phone", "postalCode"].includes(name) ? "ltr" : "auto",
        "aria-invalid": Boolean(issues[name]),
        "aria-describedby": issues[name] ? name + "-error" : undefined,
    });
    const feedback = (name: string) => issues[name] && (
        <p role="alert" id={name + "-error"} className="text-sm text-red-800">{tr(issues[name], "Check this field.")}</p>
    );
    const [justSaved, setJustSaved] = useState(false);

    const { data, isLoading, isError } = useQuery({
        queryKey: ["customer-profile", user?.id],
        enabled: authenticated && !authLoading && Boolean(user?.id),
        queryFn: async () =>
            (await apiClient.get("/v1/customers/me")).data.data,
    });

    const save = useMutation({
        mutationFn: async () =>
            apiClient.post("/v1/customers/me/addresses", address),
        onError: error => {
            if (isAxiosError(error) && error.response?.data?.fieldErrors) showIssues(error.response.data.fieldErrors);
        },
        onSuccess: () => {
            setIssues({});
            setAddress(emptyAddress);
            setJustSaved(true);
            setTimeout(() => setJustSaved(false), 4000);
            void queryClient.invalidateQueries({
                queryKey: ["customer-profile"],
            });
        },
    });

    if (!user && session === "offline")
        return <section className="p-6" role="status">{tr("Waiting for a connection to check your account.")}</section>;
    if (authLoading) {
        return (
            <div
                role="status"
                className="flex min-h-[60vh] flex-col items-center justify-center gap-3 bg-[#fbf8f2] text-[#7c2638]"
            >
                <Loader2 className="h-7 w-7 animate-spin" />
                <p className="text-xs font-medium tracking-wide text-[#766a5e]">
                    {tr("Loading your account…")}</p>
            </div>
        );
    }

    if (!authenticated) {
        return (
            <main className="min-h-[75vh] bg-[#fbf8f2] px-4 py-14 sm:py-24">
                <section className="relative mx-auto max-w-lg overflow-hidden rounded-3xl border border-[#e5dace] bg-white p-8 text-center shadow-[0_24px_60px_-15px_rgba(41,35,31,0.1)] sm:p-11">
                    <div
                        aria-hidden="true"
                        className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-[#7c2638] via-[#d7ba8b] to-[#8c624a]"
                    />
                    <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[#e6dcd0] bg-[#fbf8f2] text-[#7c2638]">
                        <User className="h-6 w-6" />
                    </span>
                    <p className="mt-5 text-[11px] font-semibold uppercase tracking-[0.24em] text-[#8c624a]">
                        {tr("Al-Falah Art · Customer Portal")}</p>
                    <h1 className="mt-2 font-serif text-3xl text-[#241e1a] sm:text-4xl">
                        {tr("Your profile")}</h1>
                    <p className="mt-3 text-sm leading-6 text-[#6c6156]">
                        {tr("Sign in to manage your saved delivery addresses and speed up future print orders.")}</p>
                    <a
                        href={googleSignInUrl("/account/profile")}
                        className="mt-7 inline-flex min-h-12 w-full items-center justify-center rounded-full bg-[#7c2638] px-6 text-sm font-semibold text-white shadow-md shadow-[#7c2638]/20 transition hover:bg-[#64202f]"
                    >
                        {tr("Sign in with Google")}</a>
                </section>
            </main>
        );
    }

    const addresses: SavedAddress[] = data?.addresses ?? [];
    const displayName =
        data?.customer?.name || user?.name || user?.email?.split("@")[0] || tr("Customer");
    const displayEmail = data?.customer?.email || user?.email;
    const initials = displayName
        .split(" ")
        .map((part: string) => part[0])
        .slice(0, 2)
        .join("")
        .toUpperCase();

    return (
        <main className="min-h-[75vh] bg-[#fbf8f2] text-[#29231f]">
            <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
                {/* Account Header */}
                <header className="mb-8 flex flex-col gap-5 border-b border-[#e6dcd0] pb-7 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-4">
                        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-[#dfd2c3] bg-gradient-to-br from-[#7c2638] to-[#561826] font-serif text-xl font-semibold text-white shadow-sm">
                            {initials || <User className="h-6 w-6" />}
                        </div>
                        <div className="min-w-0">
                            <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-[#8c624a]">
                                {tr("Account & Delivery Book")}</p>
                            <h1 className="mt-1 truncate font-serif text-3xl tracking-tight text-[#241e1a] sm:text-4xl">
                                {tr("Saved addresses")}</h1>
                            <p className="mt-1 truncate text-xs text-[#6c6156] sm:text-sm">
                                {displayName}
                                {displayEmail ? ` · ${displayEmail}` : ""}
                            </p>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                        <Link
                            to="/account/orders"
                            className="inline-flex min-h-10 items-center gap-2 rounded-full border border-[#dfd2c3] bg-white px-4 py-2 text-xs font-semibold text-[#3d342d] shadow-2xs transition hover:border-[#b99f84] hover:bg-[#fdfaf5] sm:text-sm"
                        >
                            <Package className="h-4 w-4 text-[#7c2638]" />
                            <span>{tr("My orders")}</span>
                        </Link>
                        <Link
                            to="/enquiry"
                            className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-[#7c2638] px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-[#64202f] sm:text-sm"
                        >
                            <Sparkles className="h-3.5 w-3.5" />
                            <span>{tr("New quote")}</span>
                        </Link>
                    </div>
                </header>

                {/* Two-Column Layout: Saved Address List + Add Address Form */}
                <div className="grid grid-cols-1 gap-7 lg:grid-cols-[1.2fr_1fr] lg:items-start">
                    {/* Left Column: Saved Addresses */}
                    <section
                        aria-labelledby="saved-addresses-heading"
                        className="space-y-4"
                    >
                        <div className="flex items-center justify-between">
                            <div>
                                <h2
                                    id="saved-addresses-heading"
                                    className="font-serif text-2xl text-[#241e1a]"
                                >
                                    {tr("Your delivery locations")}</h2>
                                <p className="mt-0.5 text-xs text-[#766a5e]">
                                    {tr("Used for courier shipments of wedding cards, posters, and custom prints.")}</p>
                            </div>
                            {!isLoading && !isError && (
                                <span className="rounded-full border border-[#e5dace] bg-white px-3 py-1 font-mono text-xs font-medium text-[#6c6156]">
                                    {addresses.length}{" "}
                                    {tr("saved")}
                                </span>
                            )}
                        </div>

                        {isLoading ? (
                            <div
                                role="status"
                                aria-label={tr("Loading profile")}
                                className="space-y-3.5"
                            >
                                {[...Array(2)].map((_, idx) => (
                                    <div
                                        key={idx}
                                        className="animate-pulse rounded-3xl border border-[#e5dace] bg-white p-5 sm:p-6"
                                    >
                                        <div className="flex items-center justify-between">
                                            <div className="h-4 w-40 rounded bg-[#ebe2d5]" />
                                            <div className="h-5 w-16 rounded-full bg-[#f1e7da]" />
                                        </div>
                                        <div className="mt-3 h-3.5 w-3/4 rounded bg-[#efe7dc]" />
                                        <div className="mt-2 h-3.5 w-1/2 rounded bg-[#efe7dc]" />
                                    </div>
                                ))}
                            </div>
                        ) : isError ? (
                            <div
                                role="alert"
                                className="flex items-start gap-3 rounded-2xl border border-[#f1c4c8] bg-[#fff0f1] p-4 text-sm text-[#9b293b]"
                            >
                                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
                                <div>
                                    <p className="font-semibold">
                                        {tr("Could not load saved addresses")}</p>
                                    <p className="mt-0.5 text-xs">
                                        {tr("Your saved addresses could not be loaded. Refresh to try again.")}</p>
                                </div>
                            </div>
                        ) : addresses.length === 0 ? (
                            <div className="rounded-3xl border border-dashed border-[#d8cbbd] bg-white/80 p-8 text-center sm:p-11">
                                <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#f5efe6] text-[#8c624a]">
                                    <Home className="h-5 w-5" />
                                </span>
                                <h3 className="mt-4 font-serif text-xl text-[#241e1a]">
                                    {tr("No addresses saved yet")}</h3>
                                <p className="mx-auto mt-1.5 max-w-sm text-xs leading-5 text-[#766a5e] sm:text-sm">
                                    {tr("Add a home, office, or venue address using the form to make future courier deliveries seamless.")}</p>
                            </div>
                        ) : (
                            <div className="space-y-3.5">
                                {addresses.map((item) => (
                                    <article
                                        key={item._id}
                                        className={`group relative overflow-hidden rounded-3xl border p-5 transition-all sm:p-6 ${
                                            item.isDefault
                                                ? "border-[#7c2638]/40 bg-gradient-to-br from-[#fdf8f5] to-white shadow-sm"
                                                : "border-[#e5dace] bg-white hover:border-[#c9b49c] hover:shadow-xs"
                                        }`}
                                    >
                                        {item.isDefault && (
                                            <span
                                                aria-hidden="true"
                                                className="absolute inset-y-0 start-0 w-1 bg-[#7c2638]"
                                            />
                                        )}

                                        <div className="flex flex-wrap items-start justify-between gap-2">
                                            <div className="flex items-center gap-2.5">
                                                <span
                                                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                                                        item.isDefault
                                                            ? "bg-[#7c2638] text-white"
                                                            : "bg-[#f5efe6] text-[#7c5842]"
                                                    }`}
                                                >
                                                    <MapPin className="h-4 w-4" />
                                                </span>
                                                <div>
                                                    <h3 className="font-serif text-lg font-medium text-[#241e1a]">
                                                        {item.recipientName}
                                                    </h3>
                                                    <p className="inline-flex items-center gap-1.5 font-mono text-xs text-[#6c6156]">
                                                        <Phone className="h-3 w-3 text-[#8c624a]" />
                                                        {item.phone}
                                                    </p>
                                                </div>
                                            </div>

                                            {item.isDefault && (
                                                <span className="inline-flex items-center gap-1 rounded-full border border-[#d9b8bf] bg-[#f9ecee] px-3 py-1 text-[11px] font-semibold text-[#7c2638]">
                                                    <CheckCircle2 className="h-3 w-3" />
                                                    {tr("Default")}</span>
                                            )}
                                        </div>

                                        <div className="mt-4 border-t border-[#f0e8dd] pt-3.5 text-sm leading-relaxed text-[#4d433a]">
                                            <p>
                                                {item.addressLine1}
                                                {item.addressLine2
                                                    ? `, ${item.addressLine2}`
                                                    : ""}
                                            </p>
                                            <p className="mt-0.5 text-[#6c6156]">
                                                {item.city}
                                                {item.state
                                                    ? `, ${item.state}`
                                                    : ""}{" "}
                                                {item.postalCode && (
                                                    <span className="font-mono font-medium text-[#3d342d]">
                                                        — {item.postalCode}
                                                    </span>
                                                )}
                                            </p>
                                            <p className="mt-0.5 text-xs uppercase tracking-wider text-[#8c624a]">
                                                {item.country}
                                            </p>
                                        </div>
                                    </article>
                                ))}
                            </div>
                        )}
                    </section>

                    {/* Right Column: Sticky Add Address Form */}
                    <aside className="space-y-4 lg:sticky lg:top-24">
                        <form noValidate
                            onInput={event => {
                                const field = (event.target as HTMLInputElement).name;
                                if (issues[field]) setIssues(current => ({ ...current, [field]: "" }));
                            }}
                            className="space-y-4 rounded-3xl border border-[#e5dace] bg-white p-5 shadow-[0_20px_45px_-15px_rgba(41,35,31,0.08)] sm:p-7"
                            onSubmit={(event) => {
                                event.preventDefault();
                                setJustSaved(false);
                                if (save.isPending) return;
                                const result = deliveryAddress(address, true);
                                if (result.errors) return showIssues(result.errors);
                                setIssues({});
                                save.mutate();
                            }}
                        >
                            <div className="border-b border-[#efe7dc] pb-4">
                                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#8c624a]">
                                    {tr("New Destination")}</p>
                                <h2 className="mt-1 font-serif text-2xl text-[#241e1a]">
                                    {tr("Add an address")}</h2>
                            </div>

                            {justSaved && (
                                <div
                                    role="status"
                                    className="flex items-center gap-2 rounded-xl border border-[#b7d9ba] bg-[#edf7ee] px-3.5 py-2.5 text-xs font-medium text-[#1f4d26]"
                                >
                                    <CheckCircle2 className="h-4 w-4 shrink-0 text-[#2e6b37]" />
                                    <span>
                                        {tr("Address saved to your delivery book.")}</span>
                                </div>
                            )}

                            <div className="grid gap-4 sm:grid-cols-2">
                                <div className="space-y-1.5">
                                    <Label
                                        htmlFor="addr-recipient"
                                        className="text-xs font-medium text-[#3d342d]"
                                    >
                                        {tr("Recipient name *")}</Label>
                                    <Input
                                        id="addr-recipient"
                                        {...fieldProps("recipientName")}
                                        required
                                        autoComplete="name"
                                        placeholder={tr("Full name")}
                                        value={address.recipientName}
                                        onChange={(event) =>
                                            setAddress((current) => ({
                                                ...current,
                                                recipientName:
                                                    event.target.value,
                                            }))
                                        }
                                        className="h-11 rounded-xl border-[#d8cbbd] bg-white focus-visible:border-[#7c2638] focus-visible:ring-[#7c2638]/20"
                                    />
                                    {feedback("recipientName")}
                                </div>

                                <div className="space-y-1.5">
                                    <Label
                                        htmlFor="addr-phone"
                                        className="text-xs font-medium text-[#3d342d]"
                                    >
                                        {tr("Phone number *")}</Label>
                                    <Input
                                        id="addr-phone"
                                        {...fieldProps("phone")}
                                        type="tel"
                                        required
                                        autoComplete="tel"
                                        placeholder={tr("10-digit mobile")}
                                        value={address.phone}
                                        onChange={(event) =>
                                            setAddress((current) => ({
                                                ...current,
                                                phone: event.target.value,
                                            }))
                                        }
                                        className="h-11 rounded-xl border-[#d8cbbd] bg-white focus-visible:border-[#7c2638] focus-visible:ring-[#7c2638]/20"
                                    />
                                    {feedback("phone")}
                                </div>

                                <div className="space-y-1.5 sm:col-span-2">
                                    <Label
                                        htmlFor="addr-line1"
                                        className="text-xs font-medium text-[#3d342d]"
                                    >
                                        {tr("Street address / house no. *")}</Label>
                                    <Input
                                        id="addr-line1"
                                        {...fieldProps("addressLine1")}
                                        required
                                        autoComplete="address-line1"
                                        placeholder={tr("House/Flat number, street, colony")}
                                        value={address.addressLine1}
                                        onChange={(event) =>
                                            setAddress((current) => ({
                                                ...current,
                                                addressLine1:
                                                    event.target.value,
                                            }))
                                        }
                                        className="h-11 rounded-xl border-[#d8cbbd] bg-white focus-visible:border-[#7c2638] focus-visible:ring-[#7c2638]/20"
                                    />
                                    {feedback("addressLine1")}
                                </div>

                                <div className="space-y-1.5 sm:col-span-2">
                                    <Label
                                        htmlFor="addr-line2"
                                        className="text-xs font-medium text-[#3d342d]"
                                    >
                                        {tr("Apartment or landmark")}{" "}
                                        <span className="font-normal text-[#8a7d70]">
                                            {tr("(optional)")}</span>
                                    </Label>
                                    <Input
                                        id="addr-line2"
                                        {...fieldProps("addressLine2")}
                                        autoComplete="address-line2"
                                        placeholder={tr("Near masjid, chowk, or building")}
                                        value={address.addressLine2}
                                        onChange={(event) =>
                                            setAddress((current) => ({
                                                ...current,
                                                addressLine2:
                                                    event.target.value,
                                            }))
                                        }
                                        className="h-11 rounded-xl border-[#d8cbbd] bg-white focus-visible:border-[#7c2638] focus-visible:ring-[#7c2638]/20"
                                    />
                                    {feedback("addressLine2")}
                                </div>

                                <div className="space-y-1.5">
                                    <Label
                                        htmlFor="addr-city"
                                        className="text-xs font-medium text-[#3d342d]"
                                    >
                                        {tr("City / Town *")}</Label>
                                    <Input
                                        id="addr-city"
                                        {...fieldProps("city")}
                                        required
                                        autoComplete="address-level2"
                                        placeholder={tr("e.g. New Delhi")}
                                        value={address.city}
                                        onChange={(event) =>
                                            setAddress((current) => ({
                                                ...current,
                                                city: event.target.value,
                                            }))
                                        }
                                        className="h-11 rounded-xl border-[#d8cbbd] bg-white focus-visible:border-[#7c2638] focus-visible:ring-[#7c2638]/20"
                                    />
                                    {feedback("city")}
                                </div>

                                <div className="space-y-1.5">
                                    <Label
                                        htmlFor="addr-state"
                                        className="text-xs font-medium text-[#3d342d]"
                                    >
                                        {tr("State")}{" "}
                                        <span className="font-normal text-[#8a7d70]">
                                            {tr("(optional)")}</span>
                                    </Label>
                                    <Input
                                        id="addr-state"
                                        {...fieldProps("state")}
                                        autoComplete="address-level1"
                                        placeholder="e.g. Delhi / UP"
                                        value={address.state}
                                        onChange={(event) =>
                                            setAddress((current) => ({
                                                ...current,
                                                state: event.target.value,
                                            }))
                                        }
                                        className="h-11 rounded-xl border-[#d8cbbd] bg-white focus-visible:border-[#7c2638] focus-visible:ring-[#7c2638]/20"
                                    />
                                    {feedback("state")}
                                </div>

                                <div className="space-y-1.5">
                                    <Label
                                        htmlFor="addr-postal"
                                        className="text-xs font-medium text-[#3d342d]"
                                    >
                                        {tr("PIN / Postal code *")}</Label>
                                    <Input
                                        id="addr-postal"
                                        {...fieldProps("postalCode")}
                                        required
                                        inputMode="numeric"
                                        autoComplete="postal-code"
                                        placeholder={tr("e.g. 110025")}
                                        value={address.postalCode}
                                        onChange={(event) =>
                                            setAddress((current) => ({
                                                ...current,
                                                postalCode: event.target.value,
                                            }))
                                        }
                                        className="h-11 rounded-xl border-[#d8cbbd] bg-white font-mono focus-visible:border-[#7c2638] focus-visible:ring-[#7c2638]/20"
                                    />
                                    {feedback("postalCode")}
                                </div>

                                <div className="space-y-1.5">
                                    <Label
                                        htmlFor="addr-country"
                                        className="text-xs font-medium text-[#3d342d]"
                                    >
                                        {tr("Country")}</Label>
                                    <Input
                                        id="addr-country"
                                        {...fieldProps("country")}
                                        autoComplete="country-name"
                                        value={address.country}
                                        onChange={(event) =>
                                            setAddress((current) => ({
                                                ...current,
                                                country: event.target.value,
                                            }))
                                        }
                                        className="h-11 rounded-xl border-[#d8cbbd] bg-[#fbf8f2] text-[#5c5248] focus-visible:border-[#7c2638] focus-visible:bg-white focus-visible:ring-[#7c2638]/20"
                                    />
                                    {feedback("country")}
                                </div>
                            </div>

                            <label className="flex cursor-pointer items-center gap-2.5 rounded-2xl border border-[#efe7dc] bg-[#fbf8f2] px-3.5 py-3 text-xs font-medium text-[#3d342d] transition hover:border-[#cbb9a6]">
                                <input
                                    type="checkbox"
                                    checked={address.isDefault}
                                    onChange={(event) =>
                                        setAddress((current) => ({
                                            ...current,
                                            isDefault: event.target.checked,
                                        }))
                                    }
                                    className="h-4 w-4 rounded accent-[#7c2638]"
                                />
                                <span>{tr("Set as default delivery address")}</span>
                            </label>

                            {save.isError && (
                                <div
                                    role="alert"
                                    className="flex items-start gap-2 rounded-xl border border-[#f1c4c8] bg-[#fff0f1] p-3 text-xs font-medium text-[#9b293b]"
                                >
                                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                                    <span>
                                        {tr("Address could not be saved. Check the required fields.")}</span>
                                </div>
                            )}

                            <Button
                                type="submit"
                                disabled={save.isPending}
                                className="h-12 w-full rounded-full bg-[#7c2638] text-sm font-semibold text-white shadow-md shadow-[#7c2638]/20 transition hover:bg-[#64202f]"
                            >
                                {save.isPending ? (
                                    <>
                                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                        {tr("Saving address…")}</>
                                ) : (
                                    <>
                                        <Plus className="mr-2 h-4 w-4" />
                                        {tr("Save address")}</>
                                )}
                            </Button>
                        </form>

                        <div className="flex items-start gap-3 rounded-2xl border border-[#e6dcd0] bg-white/70 p-4 text-xs leading-relaxed text-[#6c6156]">
                            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#7c2638]" />
                            <p>
                                {tr("Your address and phone number are shared only with our studio dispatch team and courier partners for order delivery.")}</p>
                        </div>
                    </aside>
                </div>
            </div>
        </main>
    );
}
