FROM docker.io/node:26-alpine3.24@sha256:0b8e30cad39525bc7475b098af04fae90f37a981945a51bc129288087ec9129f AS runner

RUN apk add --no-cache dumb-init

ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
ENV NEXT_TELEMETRY_DISABLED=1

EXPOSE 3000

WORKDIR /usr/src/app

# The build context is the repository root. Next mirrors the workspace in its standalone output
# (dependencies at the top, the app in apps/frontend); inside the image both sit in one folder.
COPY --chown=node:node apps/frontend/.next/standalone/node_modules ./node_modules
COPY --chown=node:node apps/frontend/.next/standalone/apps/frontend ./
COPY --chown=node:node apps/frontend/.next/static ./.next/static
COPY --chown=node:node apps/frontend/public ./public
ARG TARGETARCH
RUN if [ -d node_modules/sharp ]; then \
      set -e; \
      arch=$([ "$TARGETARCH" = "arm64" ] && echo arm64 || echo x64); \
      sv=$(node -p "require('./node_modules/sharp/package.json').version"); \
      lv=$(node -p "require('./node_modules/sharp/package.json').optionalDependencies['@img/sharp-libvips-linuxmusl-$arch']"); \
      rm -rf node_modules/@img/sharp-*; \
      mkdir /tmp/sharp && cd /tmp/sharp; \
      npm install --no-package-lock --ignore-scripts --no-audit --no-fund "@img/sharp-linuxmusl-$arch@$sv" "@img/sharp-libvips-linuxmusl-$arch@$lv"; \
      cp -r node_modules/@img/. /usr/src/app/node_modules/@img/; \
      chown -R node:node /usr/src/app/node_modules/@img; \
      rm -rf /tmp/sharp /root/.npm; \
    fi

# The release this image belongs to (`0.2.0`), from the release tag; `dev` for other builds. The
# app shows it and compares it with the newest release.
ARG VERSION=dev
ENV SAMAN_VERSION=${VERSION}

USER node

ENTRYPOINT ["dumb-init", "--"]
CMD ["node", "server.js"]
