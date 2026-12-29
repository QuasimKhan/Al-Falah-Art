FROM node:22-alpine AS build
WORKDIR /app
COPY client/package*.json ./
RUN npm ci
COPY client/ ./
ARG VITE_API_URL=/api
ARG VITE_SHOP_WHATSAPP=
ENV VITE_API_URL=$VITE_API_URL VITE_SHOP_WHATSAPP=$VITE_SHOP_WHATSAPP
COPY shared/ /shared/
ARG LOCAL_DOCKER_BUILD=0
RUN LOCAL_DOCKER_BUILD=$LOCAL_DOCKER_BUILD npm run build

FROM node:22-alpine AS runtime
ENV NODE_ENV=production PORT=4173
WORKDIR /app
COPY client/package*.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /shared/returnPath.mjs /shared/returnPath.mjs
COPY --from=build /app/server.mjs ./server.mjs
COPY --from=build /app/renderer.mjs ./renderer.mjs
COPY --from=build /app/api/render.mjs ./api/render.mjs
COPY --from=build /app/src/lib/routePolicy.js ./src/lib/routePolicy.js
COPY --from=build /app/src/lib/ssrDocument.js ./src/lib/ssrDocument.js
COPY --from=build /app/src/lib/pageHead.js /app/src/lib/sitemap.js /app/src/lib/catalogPresentation.js ./src/lib/
COPY --from=build /app/src/lib/origins.js ./src/lib/origins.js
COPY --from=build /app/dist ./dist
EXPOSE 4173
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 CMD node -e "fetch('http://127.0.0.1:4173/').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.mjs"]
