# Build from the repository root: docker build -f apps/api/Dockerfile .
FROM mirror.gcr.io/library/node:26.15.1-alpine AS base
WORKDIR /repo

FROM base AS prune
COPY . .
RUN npx --yes turbo@2 prune @trombone-synth/api --docker

FROM base AS build
COPY --from=prune /repo/out/json/ ./
# The one install script the image needs fetches Prisma's migration engine for this platform.
RUN npm ci --ignore-scripts \
    && node node_modules/@prisma/engines/scripts/postinstall.js
COPY --from=prune /repo/out/full/ ./
RUN npx turbo run build --filter=@trombone-synth/api \
    && npm prune --omit=dev --ignore-scripts \
    && mkdir -p apps/api/node_modules

FROM base AS runtime
ENV NODE_ENV=production \
    CHECKPOINT_DISABLE=1 \
    PRISMA_HIDE_UPDATE_MESSAGE=1
# Take Alpine's security fixes before the node image is rebuilt with them. The build passes the
# date, so a reused layer cannot keep older fixes than the build's day (scripts/src/image-build.ts).
# The runtime never installs packages, so drop npm and its dependency tree.
ARG OS_UPDATES
RUN apk upgrade --no-cache \
    && rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx
COPY --from=build /repo/node_modules ./node_modules
COPY --from=build /repo/packages ./packages
COPY --from=build /repo/apps/api/package.json ./apps/api/package.json
# Versions that clash with the workspace root are installed beside the app.
COPY --from=build /repo/apps/api/node_modules ./apps/api/node_modules
COPY --from=build /repo/apps/api/dist ./apps/api/dist
# What the migration job applies before the API is rolled out: `npm run migrate` without npm.
COPY --from=build /repo/apps/api/prisma ./apps/api/prisma
COPY --from=build /repo/apps/api/prisma.config.ts ./apps/api/prisma.config.ts
# The deployed models, as `npm run models` fetched them: the API reads their manifests.
COPY apps/model/models ./apps/model/models
# The test tunes' real recordings, which the API serves beside the renders.
COPY recordings/test ./recordings/test
# The sampled trombone's sound bank, which the listening test's pool renders with as the browser does.
COPY apps/web/public/soundfonts/trombone.sf3 apps/web/public/soundfonts/LICENCE-trombone.txt ./apps/web/public/soundfonts/
USER 1000
WORKDIR /repo/apps/api
EXPOSE 3001
HEALTHCHECK CMD ["node", "-e", "fetch('http://127.0.0.1:3001/api/v1/health').then((r) => process.exit(r.ok ? 0 : 1))"]
CMD ["node", "--enable-source-maps", "dist/main.js"]
