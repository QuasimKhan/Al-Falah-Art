export type DeliveryAddress = Record<string, string> & {
    recipientName: string; phone: string; addressLine1: string; city: string; postalCode: string; country: string;
};
export function deliveryAddress(input: unknown, saved?: boolean):
    { data: DeliveryAddress; errors?: undefined } | { data?: undefined; errors: Record<string,string> };
