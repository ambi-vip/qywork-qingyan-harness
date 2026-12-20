#!/bin/sh
# 访问凭据保存在数据卷中，经标准输入交付给服务，不写入日志。
set -eu
umask 077
mkdir -p "$QYWORK_HOME" /workspace
if [ ! -s "$QYWORK_HOME/container-credentials.json" ]; then
  bun -e 'import { randomBytes } from "node:crypto"; import { writeFileSync } from "node:fs"; writeFileSync(process.env.QYWORK_HOME + "/container-credentials.json", JSON.stringify({ token: randomBytes(32).toString("hex") }) + "\n", { mode: 0o600, flag: "wx" })'
fi
exec bun /app/packages/cli/src/index.ts serve \
  --host 0.0.0.0 --port 7717 --cwd /workspace \
  --static /app/apps/web/dist --credentials-stdin \
  < "$QYWORK_HOME/container-credentials.json"
