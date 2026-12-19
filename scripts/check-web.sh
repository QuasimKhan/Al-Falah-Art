#!/bin/sh
# Check both HTML and executable assets. An SPA fallback can return HTML with a 200 status.
set -eu
base=${1%/}
html=$(curl -fsS --max-time 12 "$base/catalog")
printf '%s' "$html" | grep -q '<h1'
for kind in css js; do
    asset=$(printf '%s' "$html" | grep -oE "/assets/[a-zA-Z0-9_.-]+[.]${kind}\"" | head -n 1 | tr -d '"')
    test -n "$asset"
    content_type=$(curl -fsS --max-time 12 -o /dev/null -w '%{content_type}' "$base$asset")
    case "$kind/$content_type" in
        js/*javascript*|css/text/css*) ;;
        *) echo "Unexpected response for $asset" >&2; exit 1 ;;
    esac
done
