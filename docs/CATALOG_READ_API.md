# Public catalog read API

All catalog reads are available without a customer or admin session under `/api/v1/catalog`. Responses use `{ "success": true, "data": ... }`. Prices are returned as integer paise; clients should format them as rupees for display and must not use a client total as an order price.

## Routes

| Route | Purpose |
| --- | --- |
| `GET /categories` | Active categories, localized names/descriptions, public form schema, and SEO metadata. |
| `GET /products` | Active products whose category is also active. Optional `?category=<category-slug>` filters the list. |
| `GET /products/:slug` | One active product and its active category. Hidden or unavailable products return `404`. |
| `GET /samples` | Active design samples related to active products/categories. Optional `?product=<product-slug-or-id>` or `?category=<category-slug>` filters the list. |
| `GET /offers` | Active checkout coupons with remaining uses, the homepage hero and announcement, public shop details, team and policy copy. The storefront route `/offers` redirects to `/catalog`. |

An unknown category or sample filter returns an empty `data` list. Inactive products, categories, samples, coupons, and out-of-window promotions are omitted. Product details are not returned when their category is inactive.

## Product and metadata fields

Products include a stable `slug`, plain and localized copy, category summary, optional everyday `sizeLabel`, image URL, shipping weight, and `pricingSlabs`. The `variants` list reports available stock after reservations. Print sizes and their price lists are in `printVariants`. Each slab has `minQty`, nullable `maxQty` (`null` means no upper limit), and `unitPricePaise`. Legacy catalog rupee prices are converted to paise at read time until the separately documented migration is applied. Products without a legacy slug are addressable by their MongoDB id and use that id as the returned fallback slug.

Category, product, sample, and offer payloads include `metadata: { title, description, canonicalUrl }` for crawlable public pages. Canonical URLs use `CLIENT_URL` as their origin. The category form schema is public configuration used by the storefront; submitted content is validated and snapshotted separately by the order intake API.

Offer values use `discountType`. Percentage offers include `discountPercent`; flat offers include `discountPaise`. Coupons can also include `minimumSubtotalPaise` and `maximumDiscountPaise`. The offer banner is returned only while enabled and inside its optional start/end window. A linked code must also be available. The end instant is exclusive. These fields describe promotion eligibility; order pricing must be recomputed server-side.

## Visibility and access

The storefront is public. API route tests verify each GET path has only its read handler and does not install authentication middleware. The product-list handler test calls the handler without a user, checks that the Mongo filter requires `isActive: true` and an active category, and confirms a hidden product is not exposed.
