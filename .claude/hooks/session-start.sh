#!/bin/bash
set -euo pipefail

[ "${CLAUDE_CODE_REMOTE:-}" = "true" ] || exit 0
cd "$CLAUDE_PROJECT_DIR"

tool_version() { sed -n "s/^$1 *= *\"\(.*\)\"/\1/p" mise.toml; }
node_wanted=$(tool_version node)
pnpm_wanted=$(tool_version pnpm)

node_dir=$(ls -d "/opt/node-v$node_wanted" /opt/node-v"$node_wanted".* 2>/dev/null | sort -V | tail -1 || true)
if [ -z "$node_dir" ]; then
  node_version=$(curl -fsSL https://nodejs.org/dist/index.json |
    jq -r --arg v "v$node_wanted" '[.[] | select(.version == $v or (.version | startswith($v + ".")))][0].version')
  node_file="node-$node_version-linux-x64.tar.xz"
  download=$(mktemp -d)
  curl -fsSL -o "$download/$node_file" "https://nodejs.org/dist/$node_version/$node_file"
  curl -fsSL "https://nodejs.org/dist/$node_version/SHASUMS256.txt" | grep " $node_file$" |
    (cd "$download" && sha256sum -c - >/dev/null)
  node_dir="/opt/node-$node_version"
  mkdir -p "$node_dir"
  tar -xJf "$download/$node_file" -C "$node_dir" --strip-components=1
  rm -rf "$download"
fi

export PATH="$node_dir/bin:$PATH"
if [ "$(pnpm --version 2>/dev/null || true)" != "$pnpm_wanted" ] || [ "$(command -v pnpm)" != "$node_dir/bin/pnpm" ]; then
  npm install -g --silent "pnpm@$pnpm_wanted" >/dev/null
fi

echo "export PATH=\"$node_dir/bin:\$PATH\"" >> "$CLAUDE_ENV_FILE"
echo "Using node $(node --version) and pnpm $(pnpm --version) from mise.toml."
