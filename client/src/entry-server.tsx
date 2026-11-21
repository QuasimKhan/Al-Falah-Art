import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { StaticRouter } from 'react-router';
import { QueryClientProvider } from '@tanstack/react-query';
import { AppRoutes, createAppQueryClient, type AppInitialData } from './App';

export function render(url: string, initialData?: AppInitialData) {
    const queryClient = createAppQueryClient(initialData);
    const html = renderToString(createElement(QueryClientProvider, { client: queryClient },
        createElement(StaticRouter, { location: url }, createElement(AppRoutes))));
    return { html, initialData };
}
