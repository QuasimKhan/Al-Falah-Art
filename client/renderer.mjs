import { catalogLink, catalogPath, catalogParams, historicalLink } from '../shared/returnPath.mjs';
import { routeKind } from './src/lib/routePolicy.js';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { renderDocument } from './src/lib/ssrDocument.js';

const mime = {
    '.webp': 'image/webp',
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.woff2': 'font/woff2',
    '.ico': 'image/x-icon',
};
export function createRenderer({ dist, render, shopPages, index, webOrigin, internalApi, requestApi = fetch }) {
    return async function respond(request, response) {
        let url;
        try {
            url = new URL(request.url || '/', 'http://localhost');
            decodeURIComponent(url.pathname);
        } catch {
            response.writeHead(400);
            response.end('Invalid request');
            return;
        }
        function missing() {
            const html = renderDocument(index, {
                title: 'Page not found | Al-Falah Art', description: 'Page not found',
                canonicalUrl: webOrigin + url.pathname, noindex: true,
                contentHtml: render('/not-found').html,
            });
            response.writeHead(404, { 'cache-control': 'no-store', 'content-type': 'text/html; charset=utf-8' });
            response.end(html);
        }
        const legacy = url.pathname.match(/^\/(?:categories\/([^/]+)|gallery(?:\/([^/]+))?|offers)\/?$/);
        if (legacy && !legacy[2]) {
            response.writeHead(308, { location: historicalLink(url.searchParams, legacy[1] && decodeURIComponent(legacy[1])) });
            response.end();
            return;
        }
        if (url.pathname.startsWith('/assets/') || url.pathname === '/favicon.svg') {
            try {
                const requestedPath = normalize(decodeURIComponent(url.pathname));
                const file = resolve(dist, `.${requestedPath}`);
                if (file !== dist && !file.startsWith(`${dist}${sep}`)) throw new Error('invalid path');
                await stat(file);
                response.writeHead(200, {
                    'content-type': mime[extname(file)] || 'application/octet-stream',
                    'cache-control': 'public, max-age=31536000, immutable',
                });
                response.end(await readFile(file));
            } catch {
                response.writeHead(404);
                response.end('Not found');
            }
            return;
        }

        const kind = routeKind(url.pathname, shopPages);
        if (kind === 'missing') return missing();
        const productMatch = url.pathname.match(/^\/products\/([^/]+)\/?$/);
        const shopPage = shopPages.find(page => page.path === url.pathname.replace(/\/$/, ''));
        if (productMatch || legacy || shopPage || ['/', '/catalog', '/catalog/'].includes(url.pathname)) {
            try {
                const initialData = {};
                let metadata = {
                    title: 'Custom Printing & Design',
                    description: 'Custom printing, wedding invitations, posters and design from Al-Falah Art.',
                    canonicalUrl: new URL(url.pathname, webOrigin).toString(),
                };
                const requestData = async (path) => {
                    const res = await requestApi(`${internalApi}/api/v1${path}`, { signal: AbortSignal.timeout(4000) });
                    if (res.status === 404 && path.startsWith('/catalog/products/')) return undefined;
                    if (!res.ok) throw new Error('Catalog request failed');
                    const payload = await res.json();
                    if (payload?.data == null) throw new Error('Missing catalog response');
                    return payload;
                };
                const getData = async (path) => (await requestData(path))?.data;
                if (legacy) {
                    const sample = (await getData('/catalog/samples?' + new URLSearchParams({ sample: decodeURIComponent(legacy[2]) })))?.[0];
                    if (sample) {
                        response.writeHead(302, { location: historicalLink(url.searchParams, undefined, sample), 'cache-control': 'no-store' });
                        response.end();
                        return;
                    }
                    return missing();
                }
                if (productMatch) {
                    const slug = decodeURIComponent(productMatch[1]);
                    const [product, storefront] = await Promise.all([
                        getData(`/catalog/products/${encodeURIComponent(slug)}`),
                        getData('/catalog/offers').catch(() => undefined),
                    ]);
                    initialData.storefront = storefront;
                    if (!product) {
                        const notFoundData = { product: { slug, value: null } };
                        const notFoundResult = render(`${url.pathname}${url.search}`, notFoundData);
                        const notFoundHtml = renderDocument(index, {
                            title: 'Print option unavailable | Al-Falah Art',
                            description: 'The requested print option is unavailable.',
                            canonicalUrl: new URL(
                                url.pathname,
                                webOrigin,
                            ).toString(),
                            initialData: notFoundData,
                            contentHtml: notFoundResult.html,
                            noindex: true,
                        });
                        response.writeHead(404, {
                            'content-type': 'text/html; charset=utf-8',
                            'cache-control': 'no-store',
                        });
                        response.end(notFoundHtml);
                        return;
                    }
                    if(product.slug && product.slug!==slug){
                        response.writeHead(302,{location:catalogLink(url.searchParams,product.slug),'cache-control':'no-store'});
                        response.end();
                        return;
                    }
                    initialData.product = { slug: product.slug || product.id, value: product };
                    metadata = {
                        title: product.metadata?.title || product.name,
                        description: product.metadata?.description || product.description || '',
                        canonicalUrl: product.metadata?.canonicalUrl || metadata.canonicalUrl,
                    };
                } else if (url.pathname === '/catalog' || url.pathname === '/catalog/') {
                    const filters = catalogParams(url.searchParams);
                    const category = filters.get('category') || '';
                    const search = filters.get('q') || '';
                    const sort = filters.get('sort') || 'name_asc';
                    const params = new URLSearchParams({ category, search, sort, limit: '24' });
                    const [categories, products, storefront] = await Promise.all([
                        getData('/catalog/categories'),
                        requestData('/catalog/products?' + params),
                        getData('/catalog/offers').catch(() => undefined),
                    ]);
                    initialData.storefront = storefront;
                    if (!categories || !products) throw new Error('Catalog is unavailable');
                    initialData.categories = categories;
                    initialData.products = {
                        key: category,
                        search,
                        sort,
                        value: { items: products.data, ...products.pagination },
                    };
                    metadata = {
                        ...metadata,
                        canonicalUrl: new URL(catalogPath(categories.find(item => item.slug === category)?.slug), webOrigin).toString(),
                        title: category
                            ? `${categories.find((item) => item.slug === category)?.name || 'Print'} catalog`
                            : 'Print catalog',
                    };
                } else if (url.pathname === '/') {
                    const [categories, products, storefront] = await Promise.all([
                        getData('/catalog/categories'),
                        getData('/catalog/products'),
                        getData('/catalog/offers'),
                    ]);
                    if (categories) initialData.categories = categories;
                    if (products) initialData.featured = products;
                    if (storefront) initialData.storefront = storefront;
                    if (storefront?.hero?.title) metadata.title = storefront.hero.title;
                } else if (shopPage) {
                    metadata.title = shopPage.title;
                    metadata.description = shopPage.description;
                    initialData.storefront = await getData('/catalog/offers');
                    if (!initialData.storefront) throw new Error('Shop information unavailable');
                }
                const result = render(`${url.pathname}${url.search}`, initialData);
                const html = renderDocument(index, {
                    title: `${metadata.title} | ${initialData.storefront?.shop?.name || 'Al-Falah Art'}`,
                    description: metadata.description,
                    canonicalUrl: metadata.canonicalUrl,
                    initialData,
                    contentHtml: result.html,
                });
                response.writeHead(200, {
                    'content-type': 'text/html; charset=utf-8',
                    'cache-control': productMatch || shopPage ? 'no-cache' : 'public, max-age=60, stale-while-revalidate=300',
                });
                response.end(html);
                return;
            } catch {
                response.writeHead(503, {
                    'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'retry-after': '60',
                });
                response.end(index);
                return;
            }
        }
        response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' });
        response.end(index);
    };
}
