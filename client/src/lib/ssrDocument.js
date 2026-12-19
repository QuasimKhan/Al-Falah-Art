function escapeHtml(value = "") {
    return String(value).replace(
        /[&<>"']/g,
        (character) =>
            ({
                "&": "&amp;",
                "<": "&lt;",
                ">": "&gt;",
                '"': "&quot;",
                "'": "&#39;",
            })[character],
    );
}

export function renderDocument(
    template,
    {
        title,
        description,
        canonicalUrl,
        initialData,
        contentHtml,
        noindex = false,
    },
) {
    let html = template.replace(
        /<title>[\s\S]*?<\/title>/i,
        () => `<title>${escapeHtml(title)}</title>`,
    );
    const descriptionTag = `<meta name="description" content="${escapeHtml(description)}" />`;
    if (/<meta\s+name=["']description["']/i.test(html)) {
        html = html.replace(
            /<meta\s+name=["']description["'][^>]*>/i,
            () => descriptionTag,
        );
    } else {
        html = html.replace("</head>", () => `${descriptionTag}</head>`);
    }

    const canonicalTag = `<link rel="canonical" href="${escapeHtml(canonicalUrl)}" />`;
    if (/<link\s+rel=["']canonical["']/i.test(html)) {
        html = html.replace(
            /<link\s+rel=["']canonical["'][^>]*>/i,
            () => canonicalTag,
        );
    } else {
        html = html.replace("</head>", () => `${canonicalTag}</head>`);
    }
    if (noindex)
        html = html.replace(
            "</head>",
            '<meta name="robots" content="noindex"></head>',
        );

    const serializedData = JSON.stringify(initialData ?? {}).replace(
        /</g,
        "\\u003c",
    );
    html = html.replace(
        "</head>",
        () => `<script>window.__INITIAL_DATA__=${serializedData}</script></head>`,
    );
    return html.replace(
        '<div id="root"></div>',
        () => `<div id="root">${contentHtml}</div>`,
    );
}
