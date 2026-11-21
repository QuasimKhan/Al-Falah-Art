export function getAdminRouteDecision(user, isAuthenticated) {
    if (user?.role === "admin") return "allow";
    return isAuthenticated ? "public-home" : "sign-in";
}

export function requiresCustomerAuthentication(action, isAuthenticated) {
    const protectedActions = new Set(["customize", "upload", "submit"]);
    return protectedActions.has(action) && !isAuthenticated;
}
