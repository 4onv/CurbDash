# Engineering notes

## One room, one decision at a time

[HTTP contract](api.md) · [Operator and deployment guide](../deploy/README.md)

The default entry point runs on loopback. The managed launcher requires a dedicated HTTPS origin, a private database and a single-use creation pass. An admission table pins each database to one mode. The passes table contains unused digests and deadlines. The closures table holds only inaccessible entrance letters. Venue configuration persists across pickups. There is no rider directory or personal trip archive.


The browser sends same-origin JSON POST requests to /room. The HTTP layer in server.js serves a fixed asset list and validates request shape, size, origin metadata and request volume. rooms.js owns the SQLite connection. The client never supplies a trusted role, clock, timeline entry or status.

Every operation reads the row inside a synchronous BEGIN IMMEDIATE transaction. The server checks expiry, authenticates by role-key digest and invalidates old signals before comparing the expected version. A successful transition updates the snapshot, command ledger and timeline atomically. No asynchronous work occurs inside a transaction. A rejected stale decision still commits any necessary timeout. An exception rolls the transaction back. Pending PINs and invitation tokens are transient SQLite fields in plaintext. Limit disk access and exclude this file from backups. The cleanup job retires unused links and pending numbers even without client activity.

| State | Who can advance | Required condition | Result |
| --- | --- | --- | --- |
| Admission | Rider | Single-use pass in managed mode | Atomic redemption and room creation |
| Entrance closure | Local operator | Private filesystem access | Revise every affected unfinished room in the same transaction, clear unsafe selections and cancel its signal |
| Invitation | Prospective driver | Unused link, less than three minutes old | Restricted challenge view only |
| Pending | Rider | Six digits from trusted driver, within two minutes | Verified driver joins, invitation consumed |
| Before completion | Rider | Replace link | Old driver invalidated, history and driver selection cleared, original deadline preserved |
| Waiting | Either | Choose one of A, B, C | Independent selections, stale arrival cleared |
| Matching | Driver | Both active, doors equal | Parked, 90-second lease |
| Parked | Rider | Current revision and active peer | Heading out, new 90-second lease |
| Heading out | Rider | Current revision and active peer | Complete, read-only, at most two minutes left |
| Parked or heading out | Either | Cancel or change selection | Waiting, new revision |
| Any | Either | End with current revision | Immediate row deletion |

Matching is derived from the selections. A poll can acknowledge receipt of the specific revision previously rendered by a visible recipient tab. A device receipt never advances the human decision or extends its deadline. State changes trigger status announcements. Ordinary ticks update counters without recreating focused controls. A version conflict triggers a refresh and requires review. The client never automatically rebases a human decision.

## Failure and privacy review

| Failure or threat | Control | Remaining boundary |
| --- | --- | --- |
| Guessing an invite | Random 128-bit invitation in a URL fragment, stripped on load. One claim opens a restricted six-digit challenge. The rider must receive that number separately from the intended driver and enter it. | A forwarded link can temporarily occupy the request slot. A person who fools the rider into entering an unsolicited code can gain access. Reject and replace suspicious requests. |
| Role substitution | Each browser generates an independent 256-bit bearer key. The server stores SHA-256 digests and assigns roles from those digests. A role field alone grants nothing. | No identity verification. A stolen key or duplicated browser session can act as that role. Use HTTPS and trusted devices. |
| Duplicate, lost or out-of-order operation | Create and join retries reuse a client key. Mutations use a 128-bit nonce and expected version. The latest 64 fingerprints per room distinguish retries from reused nonces. Duplicate writes return the latest snapshot. Older versions stay invalid after eviction. | The browser retries a failed write once with the same payload. End is terminal and a repeat sees a gone room. Losing the tab can lose access. Recreate the pair. |
| Door change races parking or cancellation races acknowledgment | Only one writer can consume a revision. An entrance change clears the signal. | A participant may need to confirm again. A malicious authorized participant can lie or end a room. |
| Sleep, disconnect, restart | Visible screens poll every second. Hidden tabs stop renewing presence. Local signal hidden on fetch failure or five seconds without updates. Server checks an eight-second heartbeat gap on the next request, before renewal. Startup clears all active signals. | Brief gaps below the heartbeat threshold can recover an existing unexpired signal. Browser suspension can delay display changes. Receipts are client assertions. The server cannot infer actual attention. |
| Retention | Fixed 20-minute deadline. Completion shortens it to at most two minutes. Expired reads are rejected. Cleanup runs at startup, creation and every five seconds. SQLite secure_delete is enabled. Last 40 events retained per room. | A stopped or unwritable server cannot sweep. Files, backups and OS snapshots need their own controls. A room ID, invitation, pending number, key digests, door choices and timestamps are sensitive. The timeline is for coordination, not forensic evidence. |
| Untrusted payloads and resource pressure | Fixed door and event enums, same-origin UI, CSP, no-store, no CORS grant, strict JSON type, 1,024-byte body ceiling, 500 rooms, 3,000 POSTs and 120 starts per source IP per minute, plus 150 requests per presented role key per minute. | Address counters are transient. Proxy clients can share a bucket. Exact host and origin checks are enforced. Use upstream controls for volumetric abuse. A crowded venue behind a single proxy shares the source limit. |

## Reproduce and deploy

Run the following POSIX shell commands from the repository with Node 24.24.x on a trusted machine. Choose a new private directory outside the checkout for each demonstration. This prints the path for reuse during the restart drill. No dependency install is needed to serve the app.

```sh
umask 077
export HOST=127.0.0.1 PORT=3217
demo_dir=$(mktemp -d "$HOME/curbdash.XXXXXXXX") || exit 1
export CURBDASH_DB="$demo_dir/pickup.sqlite"
printf 'Private database %s\n' "$CURBDASH_DB"
npm start
```

From another terminal, check that `curl -fsS http://127.0.0.1:3217/` returns the entry page and that `curl -i http://127.0.0.1:3217/room` returns 404 for a GET. Open the loopback link in two windows. End both roles from one verified window and check the other returns home. Stop with Ctrl+C. For a local restart drill, start the server, pair two windows, match a door and park. Stop the process, keep the tabs open and run npm start again from the same directory. The door pair should persist and the timeline should record the reset. Neither window should show a fresh arrival until the driver reconfirms.

For a controlled demonstration on two devices, use the [restricted launcher](../deploy/README.md) with CURBDASH_ACCESS=passes and CURBDASH_ORIGIN set to the exact HTTPS origin. Run **one** Node process behind an HTTPS reverse proxy. Set HOST=127.0.0.1, PORT=3217 and CURBDASH_DB to an absolute path on a writable private local volume. Default storage is curbdash.sqlite in the process working directory. Make the directory accessible only to the service account. Terminate TLS at the proxy, restrict allowed hosts, pass the root path and /room without rewriting, disable caching and request-body logging, and limit access to demo participants. Open the same HTTPS origin on both devices. A localhost link cannot connect a second device.

Do not use multiple workers, serverless instances, ephemeral disks or static hosting. A sidecar SQLite lock refuses a second Node server on the same path. Use one canonical database path. Heartbeats and throttle counters are process-local. A local operator command takes a short SQLite transaction independently without running server startup logic. SQLite uses full synchronous commits with a rollback journal. The server depends on a stable system clock. Use a dedicated origin. After successful installation on localhost or HTTPS, a network-first service worker can reopen the seven public shell assets offline. It never handles room POSTs. No offline action queue exists. No fresh data means no arrival signal. Bump the shell cache name when changing offline assets.

On upgrade, active legacy rooms without verification return to rider-only access and get fresh invitations. Completed rooms retain their short expiry. For planned maintenance, let old rooms expire before upgrading. Stop and restart against the same volume for upgrades. Verify room expiration and reconnect behavior before a demonstration. No public deployment, penetration test or regulatory assessment was performed.

## Evidence

Run the commands in the [README](../README.md). The following results were measured in a cloud Linux workspace with Node 24.24.0 and Chromium. Local measurements do not estimate performance on a mobile carrier.

- All 27 Node cases passed. They include 100 repeated pickups, a 32-way race on one creation pass, cross-room access attempts, atomic entrance closure rollback, twelve simultaneous invitation claims, delivery authorization, duplicate and stale commands, real HTTP requests, timer boundaries, secure deletion checks, abrupt database reopen, concurrent ownership and injected transaction failure.
- The loopback stress run used a fresh SQLite file, 40 rooms, 80 independent credentials and 680 requests. The suite verified 80 expected conflicts, 80 suppressed retries, unique rooms and matching final event streams. The run took 1,163 ms with a 270 ms request p95. This is a burst test, not a capacity guarantee.
- A separate process test stopped the Node server abruptly and reopened its SQLite file. Door B survived. The driver had to reconfirm.
- Chromium exercised two independent contexts, a 375 × 812 touch viewport and a 1280 × 820 desktop viewport. Width checks covered 320 through 1440 px. Coverage includes wrong verification number, pending driver reload, keyboard map selection, touch selection, offline reload and cache allowlist, a lost HTTP response after commit, cancellation of a mismatched shortcut, revoked access, clearing local credentials and end-for-both.
- Five fresh browser contexts per viewport measured median navigation load times of 92 ms at 1440 px and 56 ms at 390 px with reduced motion. The reduced-motion run reported a 0 s primary-button transition. The journey also checks that animated marker halos are disabled. Physical phones, assistive technology and patient outcomes remain untested.


### Managed mode and mobile testing

The managed browser test uses four isolated contexts and two simultaneous pickups. A closes while a rider acknowledgment is in flight. The server rejects that revision, clears the signal and leaves the other pickup at C active. We then close every entrance, reopen B, abruptly kill and restart Node, reload the tabs, finish, delete and repeat. The client handles a simulated 429 by hiding the arrival and respecting a three-second Retry-After. The server rate windows are separately exercised over loopback.

In portrait at 320 × 568 the action ran from y=265 to 309 and the map from y=360 to 527. The map target measured 45 CSS pixels wide. At 568 × 320 the action ended at y=240 and the diagram at y=306. Other checks cover 375 × 667, 390 × 844, 430 × 932, 768 × 1024, 800 × 600, 844 × 390, 667 × 375 and 360 × 640. The test checks focus, hit testing, large text mode and whether the primary action overlaps any door.

With service workers blocked for controlled fault injection, the managed suite substitutes a captured parking response after the server closes A and again in a later pickup. Neither replay can restore the old arrival. The later pickup must receive a fresh device receipt in both directions, with one human response. The separate browser suite exercises the installed offline shell.

### Constrained network

Run `python network_test.py` against a fresh local instance. Chromium emulates 300 ms latency, 1 Mbps down and 0.5 Mbps up in two independent 390 × 844 touch contexts. Both start cold with service workers blocked to isolate transport. The separate browser suite covers the installed offline shell. Timings include browser automation and polling. The tap clock starts before Playwright invokes the control. The final two timings are single observations.

| Measurement | Observations in ms | Median in ms |
| --- | --- | --- |
| Prior release before resizing the header, original 418,810-byte logo | 4434, 4526 | 4480 |
| Navigation to load, 36,297-byte header | 1896, 1795 | 1845.5 |
| Parking tap to rider heading | 517, 898, 1475, 878, 901 | 898 |
| Same tap to driver seeing the device receipt | 1898, 1838, 2285, 2198, 1735 | 1898 |
| Driver disconnect to rider signal removal | 8205 | — |
| Restore network to both views current | 815 | — |

The heartbeat deadline begins at the last successful contact, which can precede the simulated disconnect. The eight-second peer timeout means that the other screen can briefly display a previous report. On reconnect after this gap, the test checks that the rider cannot act on it. No guarantee of delivery, connection quality or human attention follows from these measurements.

The original supplied PNG stays in the repository. The HTTP allowlist and offline shell use only the smaller header. To regenerate that derivative with ImageMagick 6, run `convert public/CurbDash.png -resize 555x185 -strip -define png:compression-level=9 PNG32:public/header.png` and increment the offline cache version.


### Unaccelerated retention, storage capacity and sustained service

- Run `python3 lifetime_test.py` with Playwright installed for a one-hour private rehearsal. The first parking report cleared after 91.19 s. Both tabs lost access after 121.16 s following completion. A second room expired after 1,200.83 s despite continuous polling. The test checked session storage and the SQLite rows. At 3,610.13 s an unused pass had been swept and could no longer create a room.
- The capacity case in `venue.test.js` fills 500 rooms through the storage interface. One more creation returns 503 without consuming its pass. After deletion frees a slot that pass works. Closing A revised all 500 unfinished rooms in 10 and 12 ms on two runs, excluding polling and network time.
- The [complete cumulative soak log](soak-checkpoint.jsonl) contains 60 rounds and a final integrity record from one uninterrupted invocation of `npm run soak -- 60`. The final request removes the last unattended room. All 720 pickups completed across 60 forced process kills in 10,745 seconds. All 720 cross-room probes were denied. The script observed 660 expired arrival signals, 60 heartbeat losses and eight unattended room expirations. SQLite `PRAGMA integrity_check` returned `ok` and `SELECT count(*) FROM rooms` returned 0. Exit code was 0.
- The client made 272,058 loopback HTTP requests with 12 simultaneous pairs per round. Latency in milliseconds was 17 at p50, 78 at p95 and 189 at p99. The maximum was 864 ms. This represents about 25 requests per second on this machine. It is a timed recovery drill, not a public capacity estimate.
- **Build provenance** — The timed run started during development. Rounds 1–2 overlapped the access-mode changes. The child server restarted in each round, so subsequent workers used the hardened backend. The parent load generator stayed running. The final mobile changes and regression tests were separate. The backend files in this release are unchanged from `8dfaf95`. The entire soak was not rerun against the final Git commit.
- In an earlier run after adding the capacity case, `npm run verify` passed with 27 Node tests, 680 stress requests, two browser suites, the deployment launcher and abrupt-restart checks. On the repeat constrained run, the two cold loads were 1,752 and 1,791 ms, median parking visibility was 1,000 ms and median device receipt 1,990 ms. Signal withdrawal took 8,977 ms and reconnection 818 ms. These variations illustrate the effect of polling and machine load. No service-level guarantee follows.

## Handoff and HTTPS rehearsal

On the published 2c553cd build, a rejected rider pass at 390 × 667 cleared the field while the alert ended 429 CSS pixels above the viewport. Repeating the interaction after the fix put the bottom of the alert at y = 364. The field and its message were both visible. The managed browser test checks invalid rider passes and expired driver links for focus, full visibility, accessible descriptions and clearing on correction. The pairing challenge now exposes individually spaced digits to accessibility APIs. A wrong verification number marks the field invalid until the rider edits it. Browser assertions do not establish how each screen reader will pronounce it.

The mismatch action now repeats the same landmark as the comparison and the driver sees why parking is blocked. The two mobile browsers used for the recording went through Caddy over loopback HTTPS. A test client attempted to report parking with mismatched doors, then sent a separate delayed report after closure and restart. Both returned 409. In the latter case both roles were online and matched at C, so the old A revision was the decisive conflict. The approved parking report, its receipt, and the later human acknowledgment remained separate events.

The fresh run of `npm run verify` passed 27 Node tests, 680 requests across 40 rooms, the two-browser flow and four-context managed suite. The burst took 1,580 ms with a 407 ms p95. On the constrained profile described above, median parking visibility was 1,186 ms and the device receipt was visible after a median 3,051 ms across five trials. Invalidation took 7,765 ms and reconnection took 1,156 ms. These are single-machine observations. The historical soak log above is unchanged.

The separate [local HTTPS smoke test](../deploy/README.md#run-the-https-smoke-test) passed with Caddy 2.11.4, OpenSSL 3 and Node 24.24.0. It tests the checked-in TLS proxy and restricted launcher without changing the operating system trust store. Its ephemeral certificate does not establish device trust for a real venue.
