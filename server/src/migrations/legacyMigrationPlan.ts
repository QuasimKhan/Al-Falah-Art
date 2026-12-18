export type MigrationCollection = 'categories' | 'products' | 'customers' | 'payments';

export interface LegacyCategoryRecord {
    id: string;
    printFamily?: string;
}

export interface LegacyProductRecord {
    id: string;
    name: string;
    slug?: string;
    pricingSlabs: Array<{
        pricePerUnit?: number;
        unitPricePaise?: number;
    }>;
}

export interface LegacyCustomerRecord {
    id: string;
    email?: string;
    userId?: string;
}

export interface VerifiedUserRecord {
    id: string;
    email: string;
}

export interface LegacyPaymentRecord {
    id: string;
    amount?: number;
    amountPaise?: number;
    type?: 'Advance' | 'Balance' | 'Full' | string;
    purpose?: string;
    status?: string;
    currency?: string;
    provider?: string;
    razorpayOrderId?: string;
    razorpayPaymentId?: string;
}

export interface LegacyEnquiryRecord {
    id: string;
    trackingToken?: string;
}

export interface PlannedUpdate {
    id: string;
    set: Record<string, unknown>;
}

export interface LegacyMigrationPlan {
    updates: Record<MigrationCollection, PlannedUpdate[]>;
    preservedEnquiries: Array<{ id: string; trackingToken?: string }>;
    ambiguous: Array<{ recordType: string; id: string; reason: string }>;
    unresolved: Array<{ recordType: string; id: string; reason: string }>;
}

export interface LegacyMigrationInput {
    categories: LegacyCategoryRecord[];
    products: LegacyProductRecord[];
    customers: LegacyCustomerRecord[];
    verifiedUsers: VerifiedUserRecord[];
    payments: LegacyPaymentRecord[];
    enquiries: LegacyEnquiryRecord[];
}

function normalizeEmail(value: string): string {
    return value.trim().toLowerCase();
}

function slugify(value: string): string {
    return value.normalize('NFKD').toLowerCase().trim()
        .replace(/[^\p{L}\p{N}]+/gu, '-')
        .replace(/^-+|-+$/g, '');
}

function rupeesToPaise(value: number): number | null {
    if (!Number.isFinite(value) || value < 0) return null;
    const paise = Math.round((value + Number.EPSILON) * 100);
    return Number.isSafeInteger(paise) ? paise : null;
}

function addAmbiguity(
    plan: LegacyMigrationPlan,
    recordType: string,
    id: string,
    reason: string,
): void {
    plan.ambiguous.push({ recordType, id, reason });
}

export function buildLegacyMigrationPlan(input: LegacyMigrationInput): LegacyMigrationPlan {
    const plan: LegacyMigrationPlan = {
        updates: { categories: [], products: [], customers: [], payments: [] },
        preservedEnquiries: input.enquiries.map(({ id, trackingToken }) => ({ id, trackingToken })),
        ambiguous: [],
        unresolved: [],
    };

    for (const category of input.categories) {
        if (category.printFamily) continue;
        plan.updates.categories.push({ id: category.id, set: { printFamily: 'unclassified' } });
        plan.unresolved.push({
            recordType: 'category',
            id: category.id,
            reason: 'manual_print_family_classification_required',
        });
    }

    const productSlugOwners = new Map<string, string[]>();
    for (const product of input.products) {
        if (!product.slug) continue;
        const slug = product.slug.trim().toLowerCase();
        productSlugOwners.set(slug, [...(productSlugOwners.get(slug) ?? []), product.id]);
    }
    for (const [slug, ids] of productSlugOwners) {
        if (ids.length > 1) {
            ids.forEach((id) => addAmbiguity(plan, 'product', id, `duplicate_existing_slug:${slug}`));
        }
    }

    const productSlugCandidates = new Map<string, string[]>();
    for (const product of input.products) {
        if (product.slug) continue;
        const slug = slugify(product.name);
        if (!slug) {
            plan.unresolved.push({ recordType: 'product', id: product.id, reason: 'cannot_generate_slug' });
            continue;
        }
        productSlugCandidates.set(slug, [...(productSlugCandidates.get(slug) ?? []), product.id]);
    }
    for (const product of input.products) {
        const changes: Record<string, unknown> = {};
        if (!product.slug) {
            const slug = slugify(product.name);
            const existingOwners = productSlugOwners.get(slug) ?? [];
            const candidates = productSlugCandidates.get(slug) ?? [];
            if (existingOwners.length > 0 || candidates.length > 1) {
                addAmbiguity(plan, 'product', product.id, `generated_slug_collision:${slug}`);
            } else if (slug) {
                changes.slug = slug;
                productSlugOwners.set(slug, [product.id]);
            }
        }

        for (const [index, slab] of product.pricingSlabs.entries()) {
            if (slab.unitPricePaise !== undefined || slab.pricePerUnit === undefined) continue;
            const amountPaise = rupeesToPaise(slab.pricePerUnit);
            if (amountPaise === null) {
                addAmbiguity(plan, 'product', product.id, `invalid_rupee_price:slab_${index}`);
                continue;
            }
            changes[`pricingSlabs.${index}.unitPricePaise`] = amountPaise;
        }

        if (Object.keys(changes).length) plan.updates.products.push({ id: product.id, set: changes });
    }

    const customersByEmail = new Map<string, LegacyCustomerRecord[]>();
    for (const customer of input.customers) {
        if (!customer.email) continue;
        const email = normalizeEmail(customer.email);
        if (email) customersByEmail.set(email, [...(customersByEmail.get(email) ?? []), customer]);
    }

    const usersByEmail = new Map<string, VerifiedUserRecord[]>();
    for (const user of input.verifiedUsers) {
        const email = normalizeEmail(user.email);
        if (email) usersByEmail.set(email, [...(usersByEmail.get(email) ?? []), user]);
    }

    const existingUserOwners = new Map<string, string>();
    for (const customer of input.customers) {
        if (customer.userId) existingUserOwners.set(customer.userId, customer.id);
    }

    for (const customer of input.customers) {
        if (customer.userId) continue;
        if (!customer.email || !normalizeEmail(customer.email)) {
            plan.unresolved.push({ recordType: 'customer', id: customer.id, reason: 'missing_email' });
            continue;
        }

        const email = normalizeEmail(customer.email);
        const sameEmailCustomers = customersByEmail.get(email) ?? [];
        if (sameEmailCustomers.length > 1) {
            addAmbiguity(plan, 'customer', customer.id, 'multiple_legacy_customers_share_email');
            continue;
        }

        const matches = usersByEmail.get(email) ?? [];
        if (matches.length === 0) {
            plan.unresolved.push({ recordType: 'customer', id: customer.id, reason: 'no_verified_google_account_matches_email' });
            continue;
        }
        if (matches.length > 1) {
            addAmbiguity(plan, 'customer', customer.id, 'multiple_verified_google_accounts_match_email');
            continue;
        }

        const matchedUser = matches[0];
        const otherOwnerId = existingUserOwners.get(matchedUser.id);
        if (otherOwnerId && otherOwnerId !== customer.id) {
            addAmbiguity(plan, 'customer', customer.id, `google_account_already_linked_to_customer:${otherOwnerId}`);
            continue;
        }

        plan.updates.customers.push({ id: customer.id, set: { userId: matchedUser.id, email } });
        existingUserOwners.set(matchedUser.id, customer.id);
    }

    const purposeByLegacyType: Record<string, string> = {
        Advance: 'advance',
        Balance: 'balance',
        Full: 'full',
    };
    for (const payment of input.payments) {
        const changes: Record<string, unknown> = {};
        if (payment.amountPaise === undefined && payment.amount !== undefined) {
            const amountPaise = rupeesToPaise(payment.amount);
            if (amountPaise === null) {
                addAmbiguity(plan, 'payment', payment.id, 'invalid_legacy_rupee_amount');
            } else {
                changes.amountPaise = amountPaise;
            }
        }
        if (!payment.purpose && payment.type) {
            const purpose = purposeByLegacyType[payment.type];
            if (purpose) changes.purpose = purpose;
            else addAmbiguity(plan, 'payment', payment.id, `unknown_legacy_payment_type:${payment.type}`);
        }
        if (!payment.currency) changes.currency = 'INR';
        if (!payment.provider) changes.provider = payment.razorpayOrderId || payment.razorpayPaymentId ? 'razorpay' : 'legacy';
        if (Object.keys(changes).length) plan.updates.payments.push({ id: payment.id, set: changes });
    }

    for (const enquiry of input.enquiries) {
        if (!enquiry.trackingToken) {
            plan.unresolved.push({ recordType: 'enquiry', id: enquiry.id, reason: 'missing_legacy_tracking_token' });
        }
    }

    return plan;
}

export type MigrationMode = 'dry-run' | 'apply';
export type MigrationWriter = (collection: MigrationCollection, updates: PlannedUpdate[]) => Promise<void>;

export async function executeLegacyMigrationPlan(
    plan: LegacyMigrationPlan,
    mode: MigrationMode,
    write: MigrationWriter,
): Promise<number> {
    if (mode === 'dry-run') return 0;

    let writes = 0;
    for (const collection of ['categories', 'products', 'customers', 'payments'] as const) {
        const updates = plan.updates[collection];
        if (updates.length === 0) continue;
        await write(collection, updates);
        writes += updates.length;
    }
    return writes;
}
