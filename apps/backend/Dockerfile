# Runtime only: copies the binaries CI built (cargo build --release) into a small image.
FROM docker.io/ubuntu:26.04@sha256:a8417def3fc37c2d8cf513fe69ef871d415a45a27847779fae461c5047710edd AS runner

ARG APP_NAME
ARG GIT_HASH=unknown
ENV GIT_HASH=${GIT_HASH}
# buildx fills TARGETARCH (amd64/arm64) once per platform in a multi-arch build.
ARG TARGETARCH
# Where the binaries live. CI uses the defaults; `container:local` overrides them.
ARG BIN_AMD64=target/release/${APP_NAME}
ARG BIN_ARM64=target/aarch64-unknown-linux-gnu/release/${APP_NAME}

# ca-certificates: outbound TLS (SMTP, Slack, database with sslmode). Non-root user without a shell login.
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --system --no-create-home --shell /usr/sbin/nologin --uid 10001 appuser \
    && mkdir -p /data/uploads /data/backups && chown appuser /data/uploads /data/backups

COPY ${BIN_AMD64} /tmp/bin-amd64
COPY ${BIN_ARM64} /tmp/bin-arm64
RUN set -eu; \
    case "${TARGETARCH}" in \
      amd64) cp /tmp/bin-amd64 /usr/local/bin/app ;; \
      arm64) cp /tmp/bin-arm64 /usr/local/bin/app ;; \
      *) echo "Dockerfile: unsupported TARGETARCH '${TARGETARCH}'" >&2; exit 1 ;; \
    esac; \
    chmod 0755 /usr/local/bin/app; \
    rm -f /tmp/bin-amd64 /tmp/bin-arm64

# The release this image belongs to (`0.2.0`), from the release tag; `dev` for other builds. The
# app shows it and compares it with the newest release.
ARG VERSION=dev
ENV SAMAN_VERSION=${VERSION}

ENV SAMAN_UPLOAD_DIR=/data/uploads
ENV SAMAN_BACKUP_DIR=/data/backups
VOLUME /data/uploads
VOLUME /data/backups
USER appuser
CMD ["/usr/local/bin/app"]
