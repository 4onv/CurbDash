#!/bin/sh
# Run from the project root. Only the local reverse proxy can reach this socket.
set -eu
umask 077
: "${CURBDASH_DB:?Set an absolute private database path}"
: "${CURBDASH_ORIGIN:?Set an exact HTTPS origin without a path}"
export CURBDASH_ACCESS=passes HOST=127.0.0.1
exec node server.js
