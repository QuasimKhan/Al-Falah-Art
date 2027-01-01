import Developer from "./pages/Developer";
import { ProductDetail } from "./pages/ProductDetail";
import { Enquiry } from "./pages/Enquiry";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { StaticRouter } from "react-router";
import { QueryClientProvider } from "@tanstack/react-query";
import { AppRoutes } from "./App";
import { createAppQueryClient, type AppInitialData } from "./lib/queryClient";

export function render(url: string, initialData?: AppInitialData) {
    const queryClient = createAppQueryClient(initialData);
    const html = renderToString(
        createElement(
            QueryClientProvider,
            { client: queryClient },
            createElement(
                StaticRouter,
                { location: url },
                <AppRoutes ProductDetail={ProductDetail} Enquiry={Enquiry} Profile={Developer} />,
            ),
        ),
    );
    queryClient.clear();
    return { html, initialData };
}

export { shopPages } from "./lib/shopPages";
