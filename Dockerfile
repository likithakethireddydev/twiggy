# Everything on one address: website, API and /mcp in one container. Used by Render (render.yaml) and docker compose.
#   docker build -t twiggy . && docker run -p 3000:3000 --env-file .env twiggy
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY server/package.json server/
COPY web/package.json web/
RUN npm ci
COPY server server
COPY web web
# Next.js writes this address into its routing table when it builds. Both programs share the container, so it never changes.
ENV API_URL=http://127.0.0.1:4000 NEXT_TELEMETRY_DISABLED=1
RUN npm run build -w server && npm run build -w web
# The website carries its own packages in .next/standalone, so only the API's are needed from here on.
RUN rm -rf node_modules && npm ci --omit=dev -w server

FROM node:22-alpine
ENV NODE_ENV=production PORT=3000
WORKDIR /app
# Alpine because it carries few system packages. Its security updates are applied at each build. Nothing is installed at run time,
# so the package managers and their own dependencies go.
RUN apk upgrade --no-cache && rm -rf /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /opt/yarn* /usr/local/bin/yarn*
COPY --from=build /app/node_modules node_modules
COPY --from=build /app/server/dist server/dist
COPY --from=build /app/server/package.json server/package.json
COPY server/migrations server/migrations
COPY data data
COPY --from=build /app/web/.next/standalone site
COPY --from=build /app/web/.next/static site/web/.next/static
COPY --from=build /app/web/public site/web/public
COPY scripts/start.mjs scripts/start.mjs
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=60s CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "scripts/start.mjs"]
