const clock = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit" });

export function businessMonth(now = new Date()) {
    const parts = Object.fromEntries(clock.formatToParts(now).map(part => [part.type, part.value]));
    return parts.year + "-" + parts.month;
}

export function monthWindow(month) {
    if (typeof month !== "string" || !/^[1-9]\d{3}-(?:0[1-9]|1[0-2])$/.test(month)) return null;
    const start = new Date(month + "-01T00:00:00+05:30");
    const [year, number] = month.split("-").map(Number);
    const end = new Date(Date.UTC(year, number, 1, -5, -30));
    return { start, end };
}
