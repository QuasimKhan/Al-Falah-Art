import assert from 'node:assert/strict';
import test from 'node:test';
import type { IOrder, OrderState } from '../models/Order';
import { canTransitionOrder, transitionOrder } from './orderTransitions';

const allowedEdges: Array<[OrderState, OrderState, 'admin' | 'customer' | 'system']> = [
    ['PENDING_ADVANCE', 'ARTWORK_REVIEW', 'system'],
    ['PENDING_ADVANCE', 'CANCELLED', 'system'],
    ['ARTWORK_REVIEW', 'DESIGNING', 'admin'],
    ['DESIGNING', 'PROOF_SHARED', 'admin'],
    ['PROOF_SHARED', 'REVISION_REQUESTED', 'customer'],
    ['PROOF_SHARED', 'APPROVED_FOR_PRINT', 'customer'],
    ['REVISION_REQUESTED', 'DESIGNING', 'admin'],
    ['APPROVED_FOR_PRINT', 'PRINTING', 'admin'],
    ['PRINTING', 'QUALITY_CHECK', 'admin'],
    ['QUALITY_CHECK', 'READY_FOR_PICKUP', 'admin'],
    ['QUALITY_CHECK', 'READY_FOR_DISPATCH', 'admin'],
    ['READY_FOR_PICKUP', 'COMPLETED', 'admin'],
    ['READY_FOR_DISPATCH', 'DISPATCHED', 'admin'],
    ['READY_FOR_DISPATCH', 'COMPLETED', 'admin'],
    ['DISPATCHED', 'COMPLETED', 'admin'],
];

test('allows each documented workflow edge and records its state history', () => {
    for (const [from, to, actorType] of allowedEdges) {
        assert.equal(canTransitionOrder(from, to, actorType), true);
        const order = { state: from, stateHistory: [] } as unknown as IOrder;
        transitionOrder(order, to, { type: actorType, id: 'user-1' }, 'audit note');
        assert.equal(order.state, to);
        assert.deepEqual(order.stateHistory[0], { fromState: from, toState: to, actorType, actorId: 'user-1', note: 'audit note', occurredAt: order.stateHistory[0].occurredAt });
    }
});

test('rejects skipped states and actors without permission', () => {
    assert.equal(canTransitionOrder('PENDING_ADVANCE', 'DESIGNING', 'admin'), false);
    assert.equal(canTransitionOrder('PROOF_SHARED', 'PRINTING', 'admin'), false);
    assert.equal(canTransitionOrder('PRINTING', 'READY_FOR_DISPATCH', 'admin'), false);
    assert.equal(canTransitionOrder('QUALITY_CHECK', 'DISPATCHED', 'admin'), false);
    const order = { state: 'PROOF_SHARED', stateHistory: [] } as unknown as IOrder;
    assert.throws(() => transitionOrder(order, 'PRINTING', { type: 'admin' }), /not allowed/);
    assert.equal(order.state, 'PROOF_SHARED');
    assert.equal(order.stateHistory.length, 0);
});
