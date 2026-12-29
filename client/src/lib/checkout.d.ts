export function runCheckout(options: {
    scope: string;
    prepare: () => Promise<{ orderId: string; keyId: string; currency: string; amount: number }>;
    verify: (response: Record<string, string>) => Promise<string>;
    onInterrupted: () => Promise<unknown>;
    name: string;
    description: string;
}): Promise<string>;
