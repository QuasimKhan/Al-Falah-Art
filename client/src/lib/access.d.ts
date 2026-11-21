export type AdminRouteDecision = "allow" | "sign-in" | "public-home";

export interface RoleBearingUser {
    role?: string | null;
}

export function getAdminRouteDecision(
    user: RoleBearingUser | null | undefined,
    isAuthenticated: boolean,
): AdminRouteDecision;

export type CustomerAction = "browse" | "customize" | "upload" | "submit";

export function requiresCustomerAuthentication(
    action: CustomerAction,
    isAuthenticated: boolean,
): boolean;
