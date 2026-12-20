FROM oven/bun:1.4.2 AS bun
FROM node:22-bookworm-slim AS base
COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates git python3 python3-venv fonts-noto-cjk fonts-dejavu-core \
    && rm -rf /var/lib/apt/lists/*
RUN python3 -m venv /opt/office-venv
ENV PATH="/opt/office-venv/bin:${PATH}" \
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1
WORKDIR /app
COPY packages/runtime/office/requirements*.txt /tmp/office-deps/
RUN pip install --no-cache-dir --only-binary=:all: \
    -r /tmp/office-deps/requirements.txt -r /tmp/office-deps/requirements-optional.txt

FROM base AS build
COPY . .
RUN bun install --frozen-lockfile
RUN bun run build:web

FROM base AS runtime
RUN apt-get update && apt-get install -y --no-install-recommends procps ripgrep \
    && rm -rf /var/lib/apt/lists/*
COPY --from=build /app /app
RUN mkdir -p /data /workspace && chown node:node /data /workspace
ENV NODE_ENV=production \
    QYWORK_HOME=/data \
    QYWORK_OFFICE_DIR=/app/packages/runtime/office
USER node
EXPOSE 7717
ENTRYPOINT ["/bin/sh", "/app/deploy/entrypoint.sh"]
