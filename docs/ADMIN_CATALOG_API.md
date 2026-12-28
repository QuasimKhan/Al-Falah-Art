# Admin catalog and storefront API

All routes below are mounted under `/api/v1/admin`. Every route requires a current Google-authenticated account whose email remains in `ADMIN_EMAIL_ALLOWLIST`. `POST`, `PUT`, and `DELETE` requests also require the user-bound CSRF cookie and matching `x-csrf-token` header. Unauthorized requests return `401`; signed-in customers return `403`.

## Catalog CRUD

Category, product, design sample, design template and coupon responses expose the edit revision in `__v`. For PUT include `expectedVersion` from the record when editing began and only changed properties. For DELETE send a JSON body containing only `expectedVersion`. An absent or invalid version returns 400. A stale save returns 409 with `code=EDIT_CONFLICT` and `currentVersion`. Keep the draft and compare with a fresh GET before deliberately reapplying changes. The template file version and checkout form version have separate meanings. Release the version-aware clients before enforcing this contract.

| Method and route | Behavior |
| --- | --- |
| `GET /catalog/categories` | List categories, including hidden categories. |
| `POST /catalog/categories` | Create a category and optional versioned form definition. |
| `GET /catalog/categories/:id` | Read one category. |
| `PUT /catalog/categories/:id` | Update category copy, slug, visibility, SEO, and form schema. |
| `DELETE /catalog/categories/:id` | Soft-hide the category. |
| `GET`, `POST /catalog/products` | List and create products. Product create/update bodies include category id and quantity pricing slabs. |
| `GET`, `PUT`, `DELETE /catalog/products/:id` | Read, update, or soft-hide one product. |
| `GET`, `POST /catalog/samples` | List and create design samples associated with a product or category. |
| `GET`, `PUT`, `DELETE /catalog/samples/:id` | Read, update, or soft-hide one sample. |

Image fields accept HTTPS URLs. Product pricing uses integer `unitPricePaise`; legacy rupee slabs remain accepted for compatibility. Base and variant tables accept 1–50 inclusive tiers in submitted order. The first minimum can exceed one. Every later minimum must be one above the previous maximum. Only the last maximum may be open. Repair old gaps explicitly before saving. A form field has a unique key, localized or plain label, an allowlisted type (`text`, `textarea`, `number`, `date`, `time`, `select`, `checkbox`), direction/required settings, and optional validation bounds. Select fields require options. Records are soft-hidden instead of physically deleted so historical references remain valid.

## Settings and promotions

| Method and route | Behavior |
| --- | --- |
| `GET /site-settings` | Read the global shop, delivery, advance-payment, hero, and banner settings. |
| `PUT /site-settings` | Partially update validated settings; banner fields merge with the current banner. |
| `GET /coupons` | List coupons with discount values expressed as `discountPercent` or `discountPaise`. |
| `POST /coupons` | Create a percentage or fixed-paise coupon with minimum subtotal, date window, and optional redemption limit. |
| `GET /coupons/:id` | Read one coupon. |
| `PUT /coupons/:id` | Update coupon fields. Changing a discount requires its type and matching amount together. |
| `DELETE /coupons/:id` | Deactivate a coupon. |

The reusable coupon eligibility service checks active state, start/end dates, redemption limits, minimum subtotal, discount cap, and subtotal cap. Amounts are stored as integer paise. Validation errors return `400`, duplicate slugs/codes return `409`, and missing records return `404`.

Settings PUT requires the last displayed `expectedVersion`. An omitted delivery maximum keeps its value, null removes the ceiling and zero sets a zero ceiling. After a conflict, review the latest values before reapplying changed fields.

On product PUT, omit weight or gallery to retain them. Set `shippingWeightGrams` to null to remove the weight, disabling weight-based delivery. Replace `gallery` to set its first photo as cover or send an empty array to clear all photos. A category cover still clears with an empty `imageUrl`. When removing all variants, clear active `customSizing` in the same request.

### Publishing templates

Use a unique product, code and consecutive version. To replace an existing template, show both previews, confirm with the operator and include `replace: { id, expectedVersion }` from the latest version. Publication atomically hides that version and inserts the next one. Old order file lookups remain pinned by template ID. Revisions of a file, preview or personalisation questions require publishing a new version. Use PUT to edit the title or availability.

A coupon PUT that changes the value must include its discount type and the matching amount in percentage points or integer paise. Changing to fixed removes any percentage cap. Omitted compatible limits survive, null clears a cap or redemption limit. The limit must cover all previously used redemptions. Staff edits never change redemption counters.

### Stock names

Choose a configured stock key, using the same lowercase key for sizes that share a pool. Without configured sizes, the stock panel also permits an explicit new name. First adjustments require a positive count and `openStock: true`. With no inventory rows, only the default key is untracked. Quotes and reservations for print variants use the billed sheet's key.

Before changing size keys, review the displayed source, destination and on-hand quantity for each transfer. Affected holds or changed counts block the edit. Name changes and counts commit together with adjustment history. When merging into another pool its existing reservations stay with it. Removing all print sizes leaves named inventory available through the base product's stock selector.

### Staff lists

Read up to 100 rows per request (default 50). Use the opaque `pagination.nextCursor` as `cursor` until `hasMore` is false. Keep filters unchanged. Rows use descending creation time and ID, with undated historical records last. Start a new query on changes to search `q`, catalog visibility, inventory product or adjustment history. The history search matches adjustment reasons. Product and category selectors must preserve selected IDs when reading later pages.
