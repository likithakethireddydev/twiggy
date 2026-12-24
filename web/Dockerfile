# Build from the repository root: docker build -f web/Dockerfile --build-arg API_URL=http://server:4000 .
FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY server/package.json server/
COPY web/package.json web/
RUN npm ci -w web
COPY web web
# Next.js writes this into its routing table when it builds.
ARG API_URL=http://server:4000
ENV API_URL=$API_URL NEXT_TELEMETRY_DISABLED=1
RUN npm run build -w web

FROM node:22-slim
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0
WORKDIR /app
COPY --from=build /app/web/.next/standalone ./
COPY --from=build /app/web/.next/static web/.next/static
COPY --from=build /app/web/public web/public
USER node
EXPOSE 3000
CMD ["node", "web/server.js"]
