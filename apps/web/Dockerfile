# Build from the repository root: docker build -f apps/web/Dockerfile .
FROM mirror.gcr.io/library/node:26.15.1-alpine AS base
WORKDIR /repo

FROM base AS prune
COPY . .
RUN npx --yes turbo@2 prune @trombone-synth/web --docker

FROM base AS build
COPY --from=prune /repo/out/json/ ./
RUN npm ci --ignore-scripts
COPY --from=prune /repo/out/full/ ./
RUN npx turbo run build --filter=@trombone-synth/web

FROM base AS runtime
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000
# Take Alpine's security fixes before the node image is rebuilt with them. The build passes the
# date, so a reused layer cannot keep older fixes than the build's day (scripts/src/image-build.ts).
# The runtime never installs packages, so drop npm and its dependency tree.
ARG OS_UPDATES
RUN apk upgrade --no-cache \
    && rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx
COPY --from=build /repo/apps/web/.next/standalone ./
USER 1000
EXPOSE 3000
HEALTHCHECK CMD ["node", "-e", "fetch('http://127.0.0.1:3000/health').then((r) => process.exit(r.ok ? 0 : 1))"]
CMD ["node", "apps/web/server.js"]
