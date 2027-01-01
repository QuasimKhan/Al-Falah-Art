import { carrierDestination } from '../../../shared/carrier.mjs';
// Only expose fields required for a specific view. This also works on hydrated
// documents where the approved schema fields are prototype getters.
export function fields(value: unknown, names: string) {
    const result: Record<string, unknown> = {};
    if (!value || typeof value !== 'object') return result;
    for (const name of names.split(' ')) {
        const field = (value as Record<string, unknown>)[name];
        if (field !== undefined) result[name] = field;
    }
    return result;
}

const contact = 'name phone email';
const file = 'originalName mimeType sizeBytes';
const price = 'currency subtotalPaise unitPricePaise discountPaise platformFeePaise deliveryChargePaise totalPaise advancePaise balancePaise';

export function addressView(address: unknown) {
    return fields(address, '_id label recipientName phone addressLine1 addressLine2 city state postalCode country isDefault');
}

export function proofView(proof: unknown) {
    return fields(proof, '_id version ' + file + ' adminNote customerDecision customerComment decidedAt createdAt');
}

export function customerView(customer: { addresses?: unknown[] }, detail = false) {
    return {
        ...fields(customer, '_id ' + contact),
        ...(detail ? { addresses: customer.addresses?.map(addressView) ?? [] } :
            { addressCount: customer.addresses?.length ?? 0 }),
    };
}

type Sale = {
    productSnapshot: unknown;
    priceSnapshot: unknown;
    printChoice?: unknown;
    stateHistory?: unknown[];
    attachments?: unknown[];
    customerId?: unknown;
    deliveryTracking?: object;
    shippingAddress?: object;
    designSourceSnapshot?: { template?: object };
    printSpecificationsSnapshot?: object;
    formSnapshot?: object;
    recordSnapshot?: { shop?: unknown; customer?: object };
};

export function summaryView(order: Sale) {
    return {
        ...fields(order, '_id orderNumber quantity state createdAt checkoutId fulfillmentType'),
        productSnapshot: fields(order.productSnapshot, 'productId productName imageUrl sku compareAtPaise offerLabel'),
        priceSnapshot: fields(order.priceSnapshot, 'totalPaise'),
    };
}

export function trackingView(order: Sale & { state: string; productSnapshot: { productName: string } }) {
    return {
        ...fields(order, 'orderNumber quantity fulfillmentMode estimatedReadyDate estimatedDeliveryDate'),
        status: order.state.replaceAll('_', ' '),
        productId: { name: order.productSnapshot.productName },
        priceSnapshot: fields(order.priceSnapshot, 'totalPaise deliveryChargePaise'),
        printChoice: order.printChoice && fields(order.printChoice, 'label basis'),
    };
}

export function detailView(order: Sale, staff = false) {
    const snapshot = order.recordSnapshot;
    const tracking = order.deliveryTracking && fields(order.deliveryTracking, 'carrier trackingNumber trackingUrl dispatchedAt');
    if (tracking) tracking.trackingUrl = carrierDestination(tracking.trackingUrl) ?? undefined;
    return {
        ...summaryView(order),
        ...fields(order, 'feeBreakdownSnapshot promotionId promotionDiscountPaise trackingToken fulfillmentMode estimatedReadyDate estimatedDeliveryDate'),
        deliveryTracking: tracking,
        productSnapshot: fields(order.productSnapshot, 'productId productName imageUrl sku compareAtPaise offerLabel categoryName sizeLabel'),
        priceSnapshot: fields(order.priceSnapshot, price),
        printChoice: order.printChoice && fields(order.printChoice, 'label basis'),
        recordSnapshot: snapshot && {
            shop: fields(snapshot.shop, staff ? 'shopName shopPhone shopLogoUrl' : 'shopName'),
            ...(staff && snapshot.customer && { customer: fields(snapshot.customer, contact) }),
        },
        attachments: (order.attachments ?? []).map(item => fields(item, file)),
        stateHistory: (order.stateHistory ?? []).map(entry => fields(entry, 'fromState toState actorType note occurredAt')),
        ...(staff && {
            ...fields(order, '__v stockVariant shippingWeightGrams customizationData'),
            shippingAddress: order.shippingAddress && addressView(order.shippingAddress),
            printSpecificationsSnapshot: order.printSpecificationsSnapshot &&
                fields(order.printSpecificationsSnapshot, 'dimension paperGsm finish bleedMm marginNotes'),
            formSnapshot: order.formSnapshot && fields(order.formSnapshot, 'version fields'),
            designSourceSnapshot: order.designSourceSnapshot && {
                ...fields(order.designSourceSnapshot, 'source personalizationData'),
                template: order.designSourceSnapshot.template && fields(order.designSourceSnapshot.template, 'title code version'),
            },
            customerId: fields(order.customerId, contact),
        }),
    };
}
