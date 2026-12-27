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

Open [the local pickup desk](http://127.0.0.1:3217). Choose **Start a pickup**, then **Open driver tab** and **Join**. Put the two windows side by side and keep both visible. **Enter the driver’s six-digit number in the rider window and select Verify driver.** In the two-window demo, read it from the other window. With separate participants, use a trusted call to your intended driver. Ignore unexpected numbers. You can also copy the driver link into a separate browser on the same computer. Links expire after three minutes. A pending driver has two minutes to verify. If the wrong person opens a link, select **Reject & replace**. After verification, use **Access & deletion** to remove the driver. This clears the previous history and driver selection while retaining the rider’s entrance and original room deadline.

![The driver chose the glass canopy instead of the clock tower](docs/driver.png)

**Try a mistake first.** Choose A on the rider screen and B on the driver screen. No parking confirmation is possible. Match A, report parking, wait for the device receipt, then acknowledge as the rider. Change to C before completion and watch the previous signal clear. See the [90-second demo and abstract](docs/demo.md).

<table><tr><td width="27%"><img src="docs/rider.png" alt="Mobile rider matching a door"></td><td><img src="docs/timeline.png" alt="Driver sees the rider response and matching door C with the timestamped timeline"></td></tr></table>

## Verify locally

```sh
npm test
npm run stress
```

Both suites use isolated temporary storage. For browser checks, leave the app running and use Python 3 with Playwright in a second terminal.

```sh
python -m pip install playwright
python -m playwright install chromium
python browser_test.py
python benchmark.py
python restart_test.py
```

The restart test launches and stops its own Node process on loopback port 3299 using a temporary database. Keep that port free. Set CHROMIUM_PATH for a compatible installed executable, CURBDASH_URL for a different local address, or PREVIEW=1 to save screenshots. Run against a local test instance with fictional data only. [Architecture, threat review, deployment and measured results](docs/engineering.md).

## Why this is a coordination protocol

A room link grants permission to request pairing. Approval, parking, device receipt, human acknowledgment and completion are separate transitions. A single SQLite transaction checks the caller, deadline and current revision before committing a change. The server handles retries without advancing twice. On restart the doors survive, while an arrival needs fresh confirmation. [Read the independent review and failure cases](docs/review.md).

## Boundaries

Do not use this demo for actual care or a real pickup. It cannot verify identity, physical presence, road conditions or that a human saw a message. Use the driver screen only while parked. If updates stop, wait indoors and check directly. No diagnosis, medical advice, live tracking, accounts, free text or patient records. No clinical validation or measured benefit to patients is claimed.

Kun selected the concept and name and supplied the CurbDash logo. OpenAI Codex assisted with research, design, implementation, the original SVG winter scene and campus diagram, review, tests and documentation. The running app uses no AI service. See [design references and context](docs/demo.md#design-notes).
