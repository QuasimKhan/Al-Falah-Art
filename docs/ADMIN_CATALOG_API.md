# Admin catalog and storefront API

All routes below are mounted under `/api/v1/admin`. Every route requires a current Google-authenticated account whose email remains in `ADMIN_EMAIL_ALLOWLIST`. `POST`, `PUT`, and `DELETE` requests also require the user-bound CSRF cookie and matching `x-csrf-token` header. Unauthorized requests return `401`; signed-in customers return `403`.

## Catalog CRUD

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

Image fields accept HTTPS URLs. Product pricing uses integer `unitPricePaise`; legacy rupee slabs remain accepted for compatibility. Pricing ranges are checked for gaps/overlaps and reversed bounds before saving. A form field has a unique key, localized or plain label, an allowlisted type (`text`, `textarea`, `number`, `date`, `time`, `select`, `checkbox`), direction/required settings, and optional validation bounds. Select fields require options. Records are soft-hidden instead of physically deleted so historical references remain valid.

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
