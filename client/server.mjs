import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { renderDocument } from './src/lib/ssrDocument.js';

const dist = resolve(fileURLToPath(new URL('./dist/', import.meta.url)));
const internalApi = (process.env.INTERNAL_API_URL || 'http://localhost:5000').replace(/\/$/, '');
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
const { render, shopPages } = await import(pathToFileURL(join(dist, 'server/entry-server.js')).href);
const index = await readFile(join(dist, 'index.html'), 'utf8');

const server = createServer(async (request, response) => {
    let url;
    try {
        url = new URL(request.url || '/', 'http://localhost');
    } catch {
        response.writeHead(400);
        response.end('Invalid request');
        return;
    }
    if (['/gallery', '/offers', '/offers/'].includes(url.pathname)) {
        response.writeHead(308, { location: '/catalog' });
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

    const productMatch = url.pathname.match(/^\/products\/([^/]+)\/?$/);
    const shopPage = shopPages.find(page => page.path === url.pathname.replace(/\/$/, ''));
    if (productMatch || shopPage || ['/', '/catalog'].includes(url.pathname)) {
        try {
            const initialData = {};
            let metadata = {
                title: 'Custom Printing & Design',
                description: 'Custom printing, wedding invitations, posters and design from Al-Falah Art.',
                canonicalUrl: new URL(url.pathname, process.env.PUBLIC_URL || 'http://localhost:4173').toString(),
            };
            const requestData = async (path) => {
                const res = await fetch(`${internalApi}/api/v1${path}`, { signal: AbortSignal.timeout(4000) });
                if (res.status === 404) return undefined;
                if (!res.ok) throw new Error('Catalog request failed');
                return res.json();
            };
            const getData = async (path) => (await requestData(path))?.data;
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
                            process.env.PUBLIC_URL || 'http://localhost:4173',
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
                    response.writeHead(302,{location:'/products/'+encodeURIComponent(product.slug)+url.search,'cache-control':'no-store'});
                    response.end();
                    return;
                }
                initialData.product = { slug: product.slug || product.id, value: product };
                metadata = {
                    title: product.metadata?.title || product.name,
                    description: product.metadata?.description || product.description || '',
                    canonicalUrl: product.metadata?.canonicalUrl || metadata.canonicalUrl,
                };
            } else if (url.pathname === '/catalog') {
                const category = url.searchParams.get('category') || '';
                const search = url.searchParams.get('q') || '';
                const sort = url.searchParams.get('sort') || 'name_asc';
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
            /* API rendering can recover on the client; serve the app shell below. */
        }
    }
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' });
    response.end(index);
});

const port = Number(process.env.PORT || 4173);
server.listen(port, '0.0.0.0', () => console.log(`Al-Falah Art web renderer listening on ${port}`));
