<img src="public/CurbDash.png" width="290" alt="CurbDash">

# Wait inside. Meet at the curb.

A winter pickup prototype for **CodeTheCure Winter Hackathon · Patient Experience & Support**.

After an oncology visit, “I'm here” can mean the other side of the building. CurbDash lets a rider and their driver independently select an entrance at the fictional Pineview Cancer Centre. A parked driver can signal arrival only when the doors match and both screens are connected. The rider decides when to acknowledge and when to mark the pickup complete.

## Run in two tabs

Use Node.js 22 or newer. No installation, API keys, account or database required.

```sh
npm start
```

Open **http://127.0.0.1:3217/** and select **Start a pickup**. Select **Open driver tab** and then **Join**. Place the tabs in two windows side by side. An alternative is to type the one-use code into a separate browser on the same computer. Keep both windows visible for the most reliable demo.

The default server accepts local connections only. Two physical devices would need the same reachable server. For a trusted, isolated demo network, set HOST to the machine's LAN address and open that address and port on both devices. Local HTTP is unencrypted and clipboard access may be unavailable. Use only fictional scenarios. Do not expose this demo server to the public internet.

## 90-second walkthrough

| Time | Show |
| --- | --- |
| 0–15 s | A winter pickup after a cancer centre visit. The rider wants to stay indoors until the driver has parked. Start a room. |
| 15–35 s | Choose Main lobby for the rider and East atrium for the driver. Both screens warn about different doors. There is no arrival control. |
| 35–50 s | Match Main lobby. As the parked driver, confirm arrival. The rider sees the actual door. |
| 50–70 s | Set the driver window offline using browser developer tools. Wait about nine seconds. The rider loses the arrival signal. Reconnect and confirm parking again. |
| 70–90 s | Acknowledge on the rider screen. Show the driver receiving that acknowledgment, then mark the pickup complete and close the room. |

## What the prototype enforces

- A single Node process keeps rooms in RAM for 20 minutes. Ending a room removes it immediately. Restarting loses all rooms.
- A random 10-character invitation admits one driver. Separate role tokens in tab session storage allow a refresh. Share the invite only with the intended driver. Whoever redeems it first gets that role.
- Vanilla browser JavaScript polls every second. Missing local updates hide the current signal. An eight-second gap in either heartbeat invalidates arrival before the server accepts a new heartbeat. Background tabs can trigger this intentionally conservative behavior.
- Version checks reject stale changes. A door change, cancellation or 90 seconds without a new stage clears active arrival or acknowledgment. The two participants must confirm again. A completed pickup is terminal.
- Large touch targets, text alongside colour, keyboard controls, focus indicators and status announcements support multiple interaction styles. No GPS, free text, patient identifiers, external analytics or medical recommendations.

## Verify

```sh
npm test
```

The Node test exercises both roles over HTTP and advances an injected clock to check expiry. For optional independent browser testing, keep the server running and use a second shell with Python 3 and Playwright.

```sh
python -m pip install playwright
python -m playwright install chromium
python browser_test.py
```

Set CHROMIUM_PATH to use an existing compatible Chromium executable. CURBDASH_URL overrides the local test address. PREVIEW=1 saves local screenshots for layout review.

## Scope and attribution

This is a synthetic hackathon demo. It cannot verify physical arrival, road conditions or identity. Drivers should only interact while parked. Contact each other directly if status is uncertain. No clinical validation, patient testing, accessibility certification or measured reduction in cold exposure is claimed. Deployment would need transport security, abuse protection, privacy review and real-world usability testing.

Kun selected the concept and name and supplied the CurbDash logo. OpenAI Codex assisted with research, design, implementation, the original SVG winter illustration, documentation and automated tests. No AI service runs in the app. No third-party artwork, maps or patient records are bundled.

Background reading includes [Canadian Cancer Society transportation programs](https://cancer.ca/en/living-with-cancer/how-we-can-help/transportation), [Waterloo Wellington cancer centre parking](https://www.wrhn.ca/wwrcp/about-us/parking) and [the event brief](https://codethecure-winter-hackathon.devpost.com/). Pineview and its doors are invented. There is no affiliation with a hospital or transport provider.
