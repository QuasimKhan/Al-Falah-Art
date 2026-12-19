# Staging end-to-end scenarios

Use Google OAuth test users, Razorpay test mode, and a staging Cloudinary folder. Keep the same test user for the order list and ownership checks.

1. Browse the public catalog, product images and pricing, and offer banner while signed out. Confirm a hidden product returns not found.
2. Choose a product and submit a wedding order containing Urdu, Hindi, and English. Test bride name off (only bride's father's name is saved) and on (both are required). Try malformed date, missing groom father, and missing revision note; the server must reject each.
3. Create a poster order using each plain-language size and include mixed-script copy. Confirm the persisted text matches the submitted Unicode characters and the price snapshot uses integer paise.
4. Pay the exact advance through Razorpay test checkout. Replay the captured webhook and confirm one verified payment and one transition to `ARTWORK_REVIEW`. Accept the artwork to start design.
5. Upload a private proof. Confirm a different customer and an unsigned Cloudinary URL cannot read it. As the owner, request changes, upload the next proof version, and approve it.
6. Move the approved order through printing, quality check and the appropriate ready state. Verify checkout charges only the stored outstanding balance; a client-supplied amount cannot change it.
7. Complete a pickup order only after recording its remaining balance and confirming collection. For courier, verify dispatch is rejected before full settlement, then add tracking and confirm delivery before completion.
8. Confirm notifications are scoped to the recipient, the read timestamp changes, SMTP failure retries without rolling back an order transition, and WhatsApp links contain the order reference with no automatic send.
9. Request one of the original legacy `/track/:trackingToken` links and confirm its enquiry history remains readable.
10. Create a capped coupon with a minimum and one use. Try both sides of the minimum, remove and reapply at review, and confirm a second order cannot take the same use. Approve cancellation and verify availability returns.
11. Verify the former `/offers` URL redirects to the catalog. Check the shop details, team and four policies after an admin edit on a narrow phone. Try saving an older copy from a second session.
12. Compare the customer receipt, paid total and remaining amount with the production job sheet after an online advance and a counter payment. Print a long brief to A4 and verify the final lines and sign-off appear without the admin navigation.
