# Order operations

## Advance and design

1. Open **Admin → Orders** and filter `PENDING ADVANCE`. A verified online advance or a recorded in-shop advance moves the order to `DESIGNING`.
2. Start the design, then upload a PDF/PNG/JPG proof from the order card. Add a short design note when helpful. Each upload receives a new version and sends an in-app/email milestone.
3. The customer can open the short-lived private proof URL, approve it for print, or request changes with a required written note. A revision places the order in `REVISION REQUESTED`; upload a new proof to return it to review.

## Print, pickup, and courier

1. An approved order can move to `PRINTING`, then `READY FOR DISPATCH`.
2. For shop pickup, the customer may pay the balance online or the admin may record the cash/UPI/card/bank transfer at the shop once the order is ready. Then use **Confirm pickup complete** after collection. Completion is rejected until the total is settled.
3. For courier orders, the customer must pay the remaining balance and configured delivery charge online before dispatch. Offline payments are disabled for courier orders. **Dispatch courier** remains blocked until the full online amount is settled. Enter the carrier and tracking number; the customer receives a shipment notification.
4. Confirm delivery before completing a courier order. The customer dashboard shows the tracking details.

## Catalog, coupons, and customers

- Use **Catalog & Pricing** to edit categories, product availability, quantities, slab prices, samples, and versioned category fields. Hidden products stay in old order snapshots but disappear from public listings.
- Use **Settings** for banners, advance percentage, delivery pricing, and shop contact. Coupon minimum values and fixed discounts are stored in paise.
- Use **Customers** to search name/phone/email. Settled spend sums verified payments; outstanding dues equal current order totals minus verified payments. Monthly revenue is grouped by payment verification date, not order creation date.
- WhatsApp actions open a prefilled message. Staff and customers review and send messages themselves; the site never sends a WhatsApp message automatically.
