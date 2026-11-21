import type { IOrder, OrderState } from '../models/Order';
import { AppError } from '../utils/AppError';

export type OrderActor = { type: 'customer' | 'admin' | 'system'; id?: string };

const transitions: Record<OrderState, Partial<Record<OrderState, readonly OrderActor['type'][]>>> = {
    PENDING_ADVANCE: { DESIGNING: ['system'] },
    DESIGNING: { PROOF_SHARED: ['admin'] },
    PROOF_SHARED: { REVISION_REQUESTED: ['customer'], APPROVED_FOR_PRINT: ['customer'] },
    REVISION_REQUESTED: { DESIGNING: ['admin'] },
    APPROVED_FOR_PRINT: { PRINTING: ['admin'] },
    PRINTING: { READY_FOR_DISPATCH: ['admin'] },
    READY_FOR_DISPATCH: { COMPLETED: ['admin'] },
    COMPLETED: {},
};

export function transitionOrder(order: IOrder, toState: OrderState, actor: OrderActor, note?: string) {
    const allowedActors = transitions[order.state]?.[toState];
    if (!allowedActors?.includes(actor.type)) throw new AppError(`Transition ${order.state} → ${toState} is not allowed for this user`, 409);
    order.stateHistory.push({ fromState: order.state, toState, actorType: actor.type, actorId: actor.id as never, note, occurredAt: new Date() });
    order.state = toState;
    return order;
}

export function canTransitionOrder(state: OrderState, toState: OrderState, actorType: OrderActor['type']) {
    return Boolean(transitions[state]?.[toState]?.includes(actorType));
}
