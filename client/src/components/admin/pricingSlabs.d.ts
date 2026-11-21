export interface PricingSlabInput {
    minQty: string;
    maxQty: string;
    unitPriceRupees: string;
}

export interface PricingSlabPayload {
    minQty: number;
    maxQty: number | null;
    unitPricePaise: number;
}

export declare function parsePricingSlabs(rows: PricingSlabInput[]): PricingSlabPayload[] | null;
