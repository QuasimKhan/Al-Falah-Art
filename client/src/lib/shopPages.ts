export const shopPages = [
    {
        path: "/about",
        field: "aboutText",
        title: "About us",
        description: "Meet the people behind your prints and get in touch with the studio.",
        copy: "We print wedding invitations, business stationery, posters and custom pieces. Bring a finished file or tell us what you need. Our team checks your artwork, shares a proof for approval and prepares your prints for pickup or delivery.",
    },
    {
        path: "/privacy",
        field: "privacyPolicy",
        title: "Privacy policy",
        description: "How we use your contact details, artwork and order information.",
        copy: `We use your Google profile, contact and delivery details, order wording and uploaded files to manage your account, prepare proofs, print orders and arrange delivery. Only share information and artwork you have permission to use.

We use cookies for sign-in and request protection. Your browser may remember language, recently viewed products and print selections. Keep your private tracking and receipt links confidential.

Our service providers include Google for sign-in, Cloudinary for file storage, Razorpay for payments, and email and delivery providers for updates and fulfilment. We record payment references and status. Enter payment credentials only in the payment provider’s checkout.

We keep order and payment records for fulfilment, accounting and dispute resolution. Contact us to request access, correction or deletion of your information. Some records may need to be retained for legal obligations.

Promotional email is optional. Use the unsubscribe link or change your preference in your account. Order messages are separate.`,
    },
    {
        path: "/terms",
        field: "termsPolicy",
        title: "Terms of service",
        description: "Placing an order, approving artwork and paying for custom printing.",
        copy: `Review the product, size, material, quantity, delivery choice and total in rupees before placing your order. Coupons apply to the print subtotal and are subject to the displayed minimum, cap, availability and expiry. One code can be used per order.

Pay the advance shown at checkout to begin work. Any remaining balance is due before collection or dispatch. Keep your order number and receipt. Contact us about an unconfirmed payment before paying again.

You must have permission to reproduce submitted content. Check names, dates, spelling, dimensions and layout in your proof. Request changes before approving it for print. Screen colours may differ from physical prints.

These terms do not limit your rights under applicable consumer law.`,
    },
    {
        path: "/shipping",
        field: "shippingPolicy",
        title: "Pickup & delivery",
        description: "Delivery charges, collection and estimated print dates.",
        copy: `Collect your order at the studio for free or choose home delivery where available. The delivery charge, estimated ready date and any estimated delivery date are shown before you place the order.

Dates depend on payment, usable artwork, proof approval and transit. Check your order page for updates. Wait for the ready notification before travelling to collect your order.

Check the address and phone number before confirming. For an address change, missing parcel or delay, contact the studio with your order number as soon as possible.`,
    },
    {
        path: "/refunds",
        field: "refundPolicy",
        title: "Cancellations & refunds",
        description: "How to request a cancellation or report a problem with a print.",
        copy: `Request cancellation from your order page when available, or contact us with the order number. Custom work may already be in production, so contact us promptly. A request is pending until the studio confirms it.

If your print is damaged, incorrect, defective or different from the approved order, keep the prints and packaging and contact us with the order number and photos if available. We will review the issue and explain the return arrangements, any shipping costs, and options for replacement or refund before you send anything back.

For accepted refunds, ask the studio for the payment reference and expected timing. Bank processing times vary. Report a missing or duplicate payment with the transaction reference. Never send a PIN, password or one-time code.

Your statutory consumer rights remain available.`,
    },
] as const;
export type ShopPage = (typeof shopPages)[number];
