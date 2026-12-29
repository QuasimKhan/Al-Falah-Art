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
                className="flex min-h-[60vh] flex-col items-center justify-center gap-3 bg-background text-primary"
            >
                <Loader2 className="h-7 w-7 animate-spin" />
                <p className="text-xs font-medium tracking-wide text-muted-foreground">
                    {tr("Loading your account…")}</p>
            </div>
        );
    }

    if (!authenticated) {
        return (
            <section className="min-h-[75vh] bg-background px-4 py-14 sm:py-24">
                <section className="relative mx-auto max-w-lg overflow-hidden rounded-lg border border-border bg-white p-8 text-center shadow-none sm:p-11">
                    <div
                        aria-hidden="true"
                        className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-primary via-inverse-secondary to-warning"
                    />
                    <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-lg border border-border bg-background text-primary">
                        <User className="h-6 w-6" />
                    </span>
                    <p className="mt-5 text-[11px] font-semibold uppercase tracking-[0.24em] text-warning">
                        {tr("Al-Falah Art · Customer Portal")}</p>
                    <h1 className="mt-2 font-serif text-3xl text-foreground sm:text-4xl">
                        {tr("Your profile")}</h1>
                    <p className="mt-3 text-sm leading-6 text-muted-foreground">
                        {tr("Sign in to manage your saved delivery addresses and speed up future print orders.")}</p>
                    <a
                        href={googleSignInUrl("/account/profile")}
                        className="mt-7 inline-flex min-h-12 w-full items-center justify-center rounded-full bg-primary px-6 text-sm font-semibold text-white shadow-md shadow-primary/20 hover:bg-primary-hover"
                    >
                        {tr("Sign in with Google")}</a>
                </section>
            </section>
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
        <section className="min-h-[75vh] bg-background text-foreground">
            <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
                {/* Account Header */}
                <header className="mb-8 flex flex-col gap-5 border-b border-border pb-7 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-4">
                        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg border border-border bg-primary font-serif text-xl font-semibold text-white shadow-sm">
                            {initials || <User className="h-6 w-6" />}
                        </div>
                        <div className="min-w-0">
                            <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-warning">
                                {tr("Account & Delivery Book")}</p>
                            <h1 className="mt-1 truncate font-serif text-3xl tracking-tight text-foreground sm:text-4xl">
                                {tr("Saved addresses")}</h1>
                            <p className="mt-1 truncate text-xs text-muted-foreground sm:text-sm">
                                {displayName}
                                {displayEmail ? ` · ${displayEmail}` : ""}
                            </p>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                        <Link
                            to="/account/orders"
                            className="inline-flex min-h-10 items-center gap-2 rounded-full border border-border bg-white px-4 py-2 text-xs font-semibold text-foreground shadow-2xs hover:border-input hover:bg-background sm:text-sm"
                        >
                            <Package className="h-4 w-4 text-primary" />
                            <span>{tr("My orders")}</span>
                        </Link>
                        <Link
                            to="/enquiry"
                            className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-primary-hover sm:text-sm"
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
                                    className="font-serif text-2xl text-foreground"
                                >
                                    {tr("Your delivery locations")}</h2>
                                <p className="mt-0.5 text-xs text-muted-foreground">
                                    {tr("Used for courier shipments of wedding cards, posters, and custom prints.")}</p>
                            </div>
                            {!isLoading && !isError && (
                                <span className="rounded-full border border-border bg-white px-3 py-1 font-mono text-xs font-medium text-muted-foreground">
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
                                        className="animate-pulse rounded-lg border border-border bg-white p-5 sm:p-6"
                                    >
                                        <div className="flex items-center justify-between">
                                            <div className="h-4 w-40 rounded bg-border" />
                                            <div className="h-5 w-16 rounded-full bg-secondary" />
                                        </div>
                                        <div className="mt-3 h-3.5 w-3/4 rounded bg-muted" />
                                        <div className="mt-2 h-3.5 w-1/2 rounded bg-muted" />
                                    </div>
                                ))}
                            </div>
                        ) : isError ? (
                            <div
                                role="alert"
                                className="flex items-start gap-3 rounded-lg border border-border bg-danger-surface p-4 text-sm text-destructive"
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
                            <div className="rounded-lg border border-dashed border-border bg-white/80 p-8 text-center sm:p-11">
                                <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-lg bg-secondary text-warning">
                                    <Home className="h-5 w-5" />
                                </span>
                                <h3 className="mt-4 font-serif text-xl text-foreground">
                                    {tr("No addresses saved yet")}</h3>
                                <p className="mx-auto mt-1.5 max-w-sm text-xs leading-5 text-muted-foreground sm:text-sm">
                                    {tr("Add a home, office, or venue address using the form to make future courier deliveries seamless.")}</p>
                            </div>
                        ) : (
                            <div className="space-y-3.5">
                                {addresses.map((item) => (
                                    <article
                                        key={item._id}
                                        className={`group relative overflow-hidden rounded-lg border p-5 transition-transform sm:p-6 ${
                                            item.isDefault
                                                ? "border-primary/40 bg-background shadow-sm"
                                                : "border-border bg-white hover:border-border hover:shadow-xs"
                                        }`}
                                    >
                                        {item.isDefault && (
                                            <span
                                                aria-hidden="true"
                                                className="absolute inset-y-0 start-0 w-1 bg-primary"
                                            />
                                        )}

                                        <div className="flex flex-wrap items-start justify-between gap-2">
                                            <div className="flex items-center gap-2.5">
                                                <span
                                                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                                                        item.isDefault
                                                            ? "bg-primary text-white"
                                                            : "bg-secondary text-warning"
                                                    }`}
                                                >
                                                    <MapPin className="h-4 w-4" />
                                                </span>
                                                <div>
                                                    <h3 className="font-serif text-lg font-medium text-foreground">
                                                        {item.recipientName}
                                                    </h3>
                                                    <p className="inline-flex items-center gap-1.5 font-mono text-xs text-muted-foreground">
                                                        <Phone className="h-3 w-3 text-warning" />
                                                        {item.phone}
                                                    </p>
                                                </div>
                                            </div>

                                            {item.isDefault && (
                                                <span className="inline-flex items-center gap-1 rounded-full border border-border bg-danger-surface px-3 py-1 text-[11px] font-semibold text-primary">
                                                    <CheckCircle2 className="h-3 w-3" />
                                                    {tr("Default")}</span>
                                            )}
                                        </div>

                                        <div className="mt-4 border-t border-border pt-3.5 text-sm leading-relaxed text-foreground">
                                            <p>
                                                {item.addressLine1}
                                                {item.addressLine2
                                                    ? `, ${item.addressLine2}`
                                                    : ""}
                                            </p>
                                            <p className="mt-0.5 text-muted-foreground">
                                                {item.city}
                                                {item.state
                                                    ? `, ${item.state}`
                                                    : ""}{" "}
                                                {item.postalCode && (
                                                    <span className="font-mono font-medium text-foreground">
                                                        — {item.postalCode}
                                                    </span>
                                                )}
                                            </p>
                                            <p className="mt-0.5 text-xs uppercase tracking-wider text-warning">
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
                            className="space-y-4 rounded-lg border border-border bg-white p-5 shadow-none sm:p-7"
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
                            <div className="border-b border-border pb-4">
                                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-warning">
                                    {tr("New Destination")}</p>
                                <h2 className="mt-1 font-serif text-2xl text-foreground">
                                    {tr("Add an address")}</h2>
                            </div>

                            {justSaved && (
                                <div
                                    role="status"
                                    className="flex items-center gap-2 rounded-xl border border-border bg-success-surface px-3.5 py-2.5 text-xs font-medium text-success"
                                >
                                    <CheckCircle2 className="h-4 w-4 shrink-0 text-success" />
                                    <span>
                                        {tr("Address saved to your delivery book.")}</span>
                                </div>
                            )}

                            <div className="grid gap-4 sm:grid-cols-2">
                                <div className="space-y-1.5">
                                    <Label
                                        htmlFor="addr-recipient"
                                        className="text-xs font-medium text-foreground"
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
                                        className="min-h-11 rounded-md border-input bg-white focus-visible:border-primary focus-visible:ring-primary/20"
                                    />
                                    {feedback("recipientName")}
                                </div>

                                <div className="space-y-1.5">
                                    <Label
                                        htmlFor="addr-phone"
                                        className="text-xs font-medium text-foreground"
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
                                        className="min-h-11 rounded-md border-input bg-white focus-visible:border-primary focus-visible:ring-primary/20"
                                    />
                                    {feedback("phone")}
                                </div>

                                <div className="space-y-1.5 sm:col-span-2">
                                    <Label
                                        htmlFor="addr-line1"
                                        className="text-xs font-medium text-foreground"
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
                                        className="min-h-11 rounded-md border-input bg-white focus-visible:border-primary focus-visible:ring-primary/20"
                                    />
                                    {feedback("addressLine1")}
                                </div>

                                <div className="space-y-1.5 sm:col-span-2">
                                    <Label
                                        htmlFor="addr-line2"
                                        className="text-xs font-medium text-foreground"
                                    >
                                        {tr("Apartment or landmark")}{" "}
                                        <span className="font-normal text-muted-foreground">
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
                                        className="min-h-11 rounded-md border-input bg-white focus-visible:border-primary focus-visible:ring-primary/20"
                                    />
                                    {feedback("addressLine2")}
                                </div>

                                <div className="space-y-1.5">
                                    <Label
                                        htmlFor="addr-city"
                                        className="text-xs font-medium text-foreground"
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
                                        className="min-h-11 rounded-md border-input bg-white focus-visible:border-primary focus-visible:ring-primary/20"
                                    />
                                    {feedback("city")}
                                </div>

                                <div className="space-y-1.5">
                                    <Label
                                        htmlFor="addr-state"
                                        className="text-xs font-medium text-foreground"
                                    >
                                        {tr("State")}{" "}
                                        <span className="font-normal text-muted-foreground">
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
                                        className="min-h-11 rounded-md border-input bg-white focus-visible:border-primary focus-visible:ring-primary/20"
                                    />
                                    {feedback("state")}
                                </div>

                                <div className="space-y-1.5">
                                    <Label
                                        htmlFor="addr-postal"
                                        className="text-xs font-medium text-foreground"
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
                                        className="min-h-11 rounded-md border-input bg-white font-mono focus-visible:border-primary focus-visible:ring-primary/20"
                                    />
                                    {feedback("postalCode")}
                                </div>

                                <div className="space-y-1.5">
                                    <Label
                                        htmlFor="addr-country"
                                        className="text-xs font-medium text-foreground"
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
                                        className="min-h-11 rounded-md border-input bg-background text-muted-foreground focus-visible:border-primary focus-visible:bg-white focus-visible:ring-primary/20"
                                    />
                                    {feedback("country")}
                                </div>
                            </div>

                            <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-border bg-background px-3.5 py-3 text-xs font-medium text-foreground hover:border-border">
                                <input
                                    type="checkbox"
                                    checked={address.isDefault}
                                    onChange={(event) =>
                                        setAddress((current) => ({
                                            ...current,
                                            isDefault: event.target.checked,
                                        }))
                                    }
                                    className="h-4 w-4 rounded accent-primary"
                                />
                                <span>{tr("Set as default delivery address")}</span>
                            </label>

                            {save.isError && (
                                <div
                                    role="alert"
                                    className="flex items-start gap-2 rounded-xl border border-border bg-danger-surface p-3 text-xs font-medium text-destructive"
                                >
                                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                                    <span>
                                        {tr("Address could not be saved. Check the required fields.")}</span>
                                </div>
                            )}

                            <Button
                                type="submit"
                                disabled={save.isPending}
                                className="h-12 w-full rounded-full bg-primary text-sm font-semibold text-white shadow-md shadow-primary/20 hover:bg-primary-hover"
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

                        <div className="flex items-start gap-3 rounded-lg border border-border bg-white/70 p-4 text-xs leading-relaxed text-muted-foreground">
                            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                            <p>
                                {tr("Your address and phone number are shared only with our studio dispatch team and courier partners for order delivery.")}</p>
                        </div>
                    </aside>
                </div>
            </div>
        </section>
    );
}
