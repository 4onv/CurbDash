# One private CurbDash instance

This is a local demonstration and a configuration example for an operator-controlled venue. No hosted service or clinical deployment is provided. Use synthetic data only. Node 24.24.x includes every runtime dependency.

## Run a restricted rehearsal on loopback

Start in the repository root from a POSIX shell. Use a fresh private directory outside the checkout. The same absolute database path must be passed to every command.

```sh
umask 077
work=$(mktemp -d "$HOME/curbdash.XXXXXXXX") || exit 1
export CURBDASH_DB="$work/venue.sqlite"
export CURBDASH_ACCESS=passes HOST=127.0.0.1 PORT=3217
unset CURBDASH_ORIGIN
node venue.js issue 2 "$work/riders.private"
node venue.js status
npm start
```

Open http://127.0.0.1:3217 in a browser on that computer. Copy one line from the private file into the rider field using a trusted local editor. Give the parked driver the dedicated link from the rider screen. Never give the driver the rider pass. The server consumes the pass at creation and stores only an unused pass digest for up to an hour. The private file is plaintext. Keep it out of logs, screenshots and backups. Remove it after distributing the passes. Issuing new passes requires a new file name. The operator can check the number unused and which entrances are closed, with no room list.

For a live drill, set CURBDASH_DB in a second terminal to the same absolute path. Pair at A, report parking and then run the following commands one by one. The first closes A across rooms. The second confirms the operator state. The third reopens A. Both participants must choose A again and the driver must reconfirm parking.

```sh
node venue.js close A
node venue.js status
node venue.js open A
```

Stop using Ctrl+C. Restart with the same environment to retain pending choices. The SQLite database pins its access mode. Switching between local and passes requires another database. Never start two servers against one database. The adjacent .lock file holds an OS-backed SQLite lock. Do not remove or replace it during service.

## Run the HTTPS smoke test

From the checkout root, use Node 24.24.x, Python 3.10+ with SQLite, a POSIX shell, OpenSSL 3 and Caddy 2.11.x. The smoke test needs no browser, existing database, DNS change, elevated port or installed certificate. Set CADDY_PATH to an absolute executable path if Caddy is outside PATH.

```sh
npm run smoke
```

The test validates this Caddyfile, generates a temporary localhost certificate, and trusts it only inside the test client with hostname checks enabled. Caddy and the restricted launcher use separate ephemeral loopback ports. The test posts to the real HTTPS endpoint. It checks foreign origin rejection, one-use admission, pairing, a mismatched parking attempt, operator closure, SIGKILL recovery, rejection of a delayed request, retry deduplication, receipt, acknowledgment, completion, deletion and SQLite integrity. Expect three lines ending in “passed” and exit status zero. All credentials and keys are temporary. No existing database is touched.

For UI coverage run `npm run verify` separately with the browser prerequisites in the [README](../README.md). That suite includes failure and recovery tests. Its launcher check uses HTTP with proxy headers. The smoke test adds the actual TLS boundary.

## Controlled HTTPS configuration

For a private two-device rehearsal use one dedicated HTTPS hostname, a private network and already-provisioned TLS material. The example Caddy configuration does not request a certificate from a public issuer when the supplied certificate and key are used. The domain below is a placeholder. Set the same CURBDASH_ORIGIN for both processes and supply certificate paths only to Caddy. Use a service account with a stable local disk, a private directory (0700) and umask 077. Keep the Node listener on loopback. A shared host, NAS, multiple workers or an ephemeral serverless filesystem is unsuitable.

```sh
export CURBDASH_DB=/srv/curbdash-private/venue.sqlite
export CURBDASH_ORIGIN=https://pickup.example
export PORT=3217
sh deploy/run.sh
```

```sh
export CURBDASH_ORIGIN=https://pickup.example
export PORT=3217
# Replace with the private interface address of the proxy for two-device use.
export CURBDASH_BIND=127.0.0.1
export CURBDASH_CERT=/srv/tls/fullchain.pem
export CURBDASH_CERT_KEY=/srv/tls/private.key
caddy validate --config deploy/Caddyfile --adapter caddyfile
caddy run --config deploy/Caddyfile --adapter caddyfile
```

The launcher requires an HTTPS origin and forces restricted access. No trailing slash, path, credentials or default port should appear in the origin. Use the same PORT value for both processes. Caddy binds to loopback unless CURBDASH_BIND is explicitly set to a local private interface. Restrict that interface with a firewall before allowing two devices. The explicit HTTPS site uses the supplied certificate. Automatic certificate management, HTTP redirects, the admin API and config persistence are disabled. Restart Caddy after configuration or certificate changes. Pass the original Host and Origin through unchanged. No access log, request body capture or cache is required. Restrict permitted clients at the network boundary and apply suitable edge throttling. The Node process ignores forwarded IP headers and sees a shared proxy bucket. There is no third-party analytics or location permission.

Run both suites before a rehearsal. Verify real certificate provisioning, DNS, private interface binding, firewall policy, physical device trust and any external failover separately. No uptime, patient benefit or regulatory compliance is asserted.
