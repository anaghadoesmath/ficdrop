#!/bin/sh
# Finder launches Terminal with a different PATH from many interactive shells.
cd "$(dirname "$0")" || exit 1
server=server.mjs
if [ -f local/server.mjs ]; then server=local/server.mjs; fi
for node_bin in "$(command -v node)" /opt/homebrew/bin/node /usr/local/bin/node \
  /opt/homebrew/opt/node@*/bin/node /usr/local/opt/node@*/bin/node; do
  if [ -x "$node_bin" ] && "$node_bin" -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 22 ? 0 : 1)' 2>/dev/null; then
    exec "$node_bin" "$server" "$@"
  fi
done
printf '%s\n' 'Install Node.js 22 or newer from https://nodejs.org/ and try again.'
printf '%s' 'Press Return to exit. '
read -r reply
exit 1
