FROM node:22-alpine AS build
WORKDIR /app
COPY server/package*.json ./
RUN npm ci
COPY server/tsconfig.json ./
COPY server/src ./src
COPY shared/ /shared/
RUN npm run build

FROM node:22-alpine AS runtime
RUN apk add --no-cache chromium
ENV NODE_ENV=production PORT=5000
WORKDIR /app
COPY server/package*.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY --from=build /shared/returnPath.mjs /shared/returnPath.mjs
COPY --from=build /shared/tiers.mjs /shared/tiers.mjs
COPY --from=build /shared/fieldIssues.mjs /shared/fieldIssues.mjs
COPY --from=build /shared/address.mjs /shared/address.mjs
COPY --from=build /shared/stockKeys.mjs /shared/stockKeys.mjs
COPY --from=build /shared/businessTime.mjs /shared/businessTime.mjs
COPY --from=build /shared/carrier.mjs /shared/carrier.mjs
EXPOSE 5000
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=5 CMD node -e "fetch('http://127.0.0.1:5000/api/v1/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/server.js"]
