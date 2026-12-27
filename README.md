<img src="public/CurbDash.png" width="250" alt="CurbDash">

# Wait inside. Meet at the curb.

“I’m here” can mean the other side of a cancer centre. On a cold day, a rider should be able to wait indoors until their driver confirms the right entrance. CurbDash pairs two screens, catches different door selections and distinguishes three events that often get collapsed into one text message.

1. **The driver reports parking.** Both screens must agree on the entrance.
2. **The rider’s device returns a receipt.** The driver can tell the update reached the app.
3. **The rider chooses to head out.** Only the rider can send this response or confirm pickup.

[CodeTheCure Winter Hackathon](https://codethecure-winter-hackathon.devpost.com/) · Patient Experience & Support · Fictional Pineview Cancer Centre

![Pineview winter pickup desk](docs/home.png)

## Try it in two windows

Use **Node.js 24.24 or newer in the 24.x line**. The application uses built-in HTTP, cryptography and SQLite. It needs no npm packages, accounts, map service or API keys.

```sh
npm start
```

Open [the local pickup desk](http://127.0.0.1:3217). Use the driver screen only when parked. Choose **Start a pickup**, then **Open driver tab** and **Join**. Put the two windows side by side and keep both visible. **Enter the driver’s six-digit number in the rider window and select Verify driver.** In the two-window demo, read it from the other window. With separate participants, use a trusted call to your intended driver. Ignore unexpected numbers. You can also copy the driver link into a separate browser on the same computer. Links expire after three minutes. A pending driver has two minutes to verify. If the wrong person opens a link, select **Reject & replace**. After verification, use **Access & deletion** to remove the driver. This clears the previous history and driver selection while retaining the rider’s entrance and original room deadline.

![The driver chose the glass canopy instead of the clock tower](docs/driver.png)

**Try a mistake first.** Choose A on the rider screen and B on the driver screen. No parking confirmation is possible. While parked, confirm the switch to A. Report parking separately and wait for the device receipt. As the rider, choose when to head out. Try changing to C before completion to see the previous signal clear. To finish, match doors and repeat the exchange, then confirm **We’re together** only after meeting. **Delete room for both** removes the shared record. **Forget access** while offline only clears the current tab. See the [challenge checklist, recording guide and abstract](docs/demo.md).

<table><tr><td width="27%"><img src="docs/rider.png" alt="Mobile rider sees a different entrance and waits inside"></td><td><img src="docs/timeline.png" alt="Driver sees the rider response and matching door C with the timestamped timeline"></td></tr></table>

## Change the venue while people are waiting

An operator can close a pickup point for snow clearance. When A closes, a driver parked at A loses that arrival, a rider who selected A must choose again, and another pair at C keeps its valid stop. The operator command commits both the closure and the affected room changes in one SQLite transaction. Reopening a door never restores an old signal.

<table><tr><td width="33%"><img src="docs/phone-driver.png" alt="Parked driver comparing the clock tower and glass canopy"></td><td width="33%"><img src="docs/closure.png" alt="A is closed, its marker has no action and the previous arrival has cleared"></td><td width="33%"><img src="docs/phone-rider.png" alt="Rider sees different entrances with both landmarks above the fold"></td></tr></table>

For a larger view without the campus drawing, choose **Large text list** above the map. The same open entrances and landmarks remain selectable. [See the large text view](docs/large-list.png) and [short landscape layout](docs/landscape.png).

For the restricted exercise, [issue single-use passes and close a door](deploy/README.md). It runs on loopback with a private database. Anonymous creation is available in local mode for quick judging. The managed launcher requires a dedicated HTTPS origin. No public deployment has been made.

Read the [HTTP contract](docs/api.md), [architecture and benchmarks](docs/engineering.md) and [design and failure review](docs/review.md).

## Verify locally

```sh
npm test
npm run stress
```

The backend suites use isolated temporary files. For the full CI run on Linux, install Python 3, Playwright and Chromium. The verification command starts and stops its own loopback servers on temporary ports. It runs the backend tests, stress test, managed launch checks, browser workflows, network benchmarks and abrupt restart checks.

```sh
python3 -m pip install playwright==1.62.0
python3 -m playwright install chromium
npm run verify
```

Run `npm run smoke` for a separate [loopback HTTPS test](deploy/README.md#run-the-https-smoke-test) with Caddy and OpenSSL. It exercises the managed deployment configuration and a real database restart.

For a compatible local Chromium executable, set CHROMIUM_PATH. Set PREVIEW=1 for screenshots. The browser scripts also accept CURBDASH_URL for an isolated local test server. Use fictional data only.

```sh
npm run soak -- 1
```

The [published 60-round log](docs/soak-checkpoint.jsonl) ends with 720 completed pickups, zero remaining rooms and a successful SQLite integrity check. See [test scope and build provenance](docs/engineering.md#unaccelerated-retention-storage-capacity-and-sustained-service). Each round lasts approximately three minutes. Twelve pickups use 24 independent credentials against a separate Node process. A round includes a dropped driver heartbeat, signal expiry, a forced process kill, fresh reports, completion and deletion. Eight or more rounds also exercise an unattended room's real 20-minute deadline. No production service is contacted.

For a separate one-hour test of real signal, completed-room, active-room and admission-pass deadlines, run `python3 lifetime_test.py`. See the [retention and load evidence](docs/engineering.md#unaccelerated-retention-storage-capacity-and-sustained-service).

## Why this is a coordination protocol

A room link grants permission to request pairing. Approval, parking, device receipt, human acknowledgment and completion are separate transitions. A single SQLite transaction checks the caller, deadline and current revision before committing a change. The server handles retries without advancing twice. On restart the doors survive, while an arrival needs fresh confirmation. [Read the independent review and failure cases](docs/review.md).

## Boundaries

Do not use this demo for actual care or a real pickup. It cannot verify identity, physical presence, road conditions or that a human saw a message. Use the driver screen only while parked. If updates stop, wait indoors and check directly. No diagnosis, medical advice, live tracking, accounts, free text or patient records. No clinical validation or measured benefit to patients is claimed.

Kun selected the concept and name and supplied the CurbDash logo. OpenAI Codex assisted with research, design, implementation, the original SVG winter scene and campus diagram, review, tests, documentation, abstract drafting and recording automation. The running app uses no AI service. See [design references and context](docs/demo.md#design-notes).
