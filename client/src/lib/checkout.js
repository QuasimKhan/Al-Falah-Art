let loading;
let active;

export function loadCheckout(host = window, page = document, timeout = 12000) {
    if (typeof host.Razorpay === "function") return Promise.resolve(host.Razorpay);
    if (!loading) {
        loading = new Promise((resolve, reject) => {
            const script = page.createElement("script");
            const timer = setTimeout(() => finish(false), timeout);
            function finish(ok) {
                clearTimeout(timer);
                script.onerror = script.onload = null;
                if (ok && typeof host.Razorpay === "function") resolve(host.Razorpay);
                else {
                    script.remove();
                    reject(Error("Payment checkout could not load. Try again."));
                }
            }
            script.src = "https://checkout.razorpay.com/v1/checkout.js";
            script.async = true;
            script.onload = () => finish(true);
            script.onerror = () => finish(false);
            try { page.head.appendChild(script); } catch { finish(false); }
        }).finally(() => { loading = undefined; });
    }
    return loading;
}

async function open({ prepare, verify, name, description, loader = loadCheckout }) {
    const Checkout = await loader();
    const { orderId, keyId, currency, amount } = await prepare();
    if (!orderId || !keyId || currency !== "INR" || !Number.isSafeInteger(amount) || amount <= 0)
        throw Error("Check the payment details with the studio.");
    return new Promise((resolve, reject) => {
        let verifying = false, failed = false;
        const checkout = new Checkout({
            key: keyId, order_id: orderId, currency, amount, name, description,
            theme: { color: "#7c2638" },
            modal: { ondismiss() {
                if (!verifying) resolve(failed ? "Payment failed. Check the status before retrying." : "Checkout closed.");
            } },
            handler(response) {
                if (verifying) return;
                verifying = true;
                Promise.resolve().then(() => verify(response)).then(resolve, reject);
            },
        });
        checkout.on("payment.failed", () => { failed = true; });
        checkout.open();
    });
}

// Share a single pending interaction across rapid clicks, including the period
// after authorization while the verification response is still in flight.
export function runCheckout(options) {
    if (active) return active.scope === options.scope
        ? active.promise
        : Promise.reject(Error("Finish the open checkout before starting another payment."));
    const promise = open(options).finally(() => { active = undefined; });
    active = { scope: options.scope, promise };
    return promise;
}
