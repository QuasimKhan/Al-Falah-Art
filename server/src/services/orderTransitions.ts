import type { IOrder, OrderState } from '../models/Order';
import { AppError } from '../utils/AppError';

export type OrderActor = { type: 'customer' | 'admin' | 'system'; id?: string };

const cancellation = { CANCELLATION_REQUESTED: ['customer', 'admin'] } as const;
const transitions: Record<OrderState, Partial<Record<OrderState, readonly OrderActor['type'][]>>> = {
    CONFIRMED:{...cancellation,READY_FOR_DISPATCH:['admin'],READY_FOR_PICKUP:['admin']},
    PENDING_ADVANCE: { CONFIRMED:['system'], ARTWORK_REVIEW: ['system'], CANCELLED: ['admin', 'system'] },
    ARTWORK_CHANGES_REQUIRED: { ...cancellation, ARTWORK_REVIEW: ['customer'] },
    CANCELLATION_REQUESTED: { CANCELLED: ['admin'], REFUND_PENDING: ['admin'] },
    REFUND_PENDING: { REFUNDED: ['admin'] },
    REFUNDED: {},
    ARTWORK_REVIEW: { ...cancellation, ARTWORK_CHANGES_REQUIRED: ['admin'], DESIGNING: ['admin'] },
    DESIGNING: { ...cancellation, PROOF_SHARED: ['admin'] },
    PROOF_SHARED: { ...cancellation, REVISION_REQUESTED: ['customer'], APPROVED_FOR_PRINT: ['customer'] },
    REVISION_REQUESTED: { ...cancellation, DESIGNING: ['admin'] },
    APPROVED_FOR_PRINT: { ...cancellation, PRINTING: ['admin'] },
    PRINTING: { QUALITY_CHECK: ['admin'] },
    QUALITY_CHECK: { READY_FOR_PICKUP: ['admin'], READY_FOR_DISPATCH: ['admin'] },
    READY_FOR_PICKUP: { COMPLETED: ['admin'] },
    READY_FOR_DISPATCH: { DISPATCHED: ['admin'], COMPLETED: ['admin'] },
    DISPATCHED: { COMPLETED: ['admin'] },
    COMPLETED: {},
    CANCELLED: {},
};

export function transitionOrder(order: IOrder, toState: OrderState, actor: OrderActor, note?: string) {
    if ((toState==='CONFIRMED' && order.fulfillmentType!=='READY_TO_SHIP') ||
        (order.fulfillmentType==='READY_TO_SHIP' && !['CONFIRMED','READY_FOR_DISPATCH','READY_FOR_PICKUP','DISPATCHED','COMPLETED','CANCELLED','CANCELLATION_REQUESTED','REFUND_PENDING','REFUNDED'].includes(toState)))
        throw new AppError('Incorrect fulfillment workflow',409);
    const expiredGift = actor.type === 'system' && order.promotionGroupSize && order.priceSnapshot.totalPaise === 0 &&
        ((['CONFIRMED', 'ARTWORK_REVIEW'].includes(order.state) && toState === 'CANCELLATION_REQUESTED') ||
         (order.state === 'CANCELLATION_REQUESTED' && toState === 'CANCELLED'));
    const allowedActors = transitions[order.state]?.[toState];
    if (!expiredGift && !allowedActors?.includes(actor.type))
        throw new AppError(`Transition ${order.state} → ${toState} is not allowed for this user`, 409);
    order.stateHistory.push({
        fromState: order.state,
        toState,
        actorType: actor.type,
        actorId: actor.id as never,
        note,
        occurredAt: new Date(),
    });
    order.state = toState;
    return order;
}

export function canTransitionOrder(state: OrderState, toState: OrderState, actorType: OrderActor['type']) {
    return Boolean(transitions[state]?.[toState]?.includes(actorType));
}
