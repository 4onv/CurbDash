# The wrong door on a winter evening

## Abstract

An oncology visit ends on a snowy afternoon. A rider is waiting beside the lobby clock. Their driver is parked under the glass canopy. Both think they are at the main entrance. A message saying “I’m here” sends one of them looking outside.

CurbDash gives each person an independent entrance choice on an illustrated campus. When their doors differ, the app names the mismatch and withholds parking confirmation. Once the doors match, a parked driver can report arrival. The driver sees when the rider’s device receives the update and, separately, when the rider chooses to head out. A door change or an expired connection clears the signal.

Each pickup has a short-lived room with two role credentials. SQLite transactions preserve the shared timeline and prevent concurrent decisions from silently overriding each other. After a restart the doors survive, but parking needs a fresh confirmation.

The demonstration uses a fictional cancer centre. It collects no GPS position or clinical details. Its goal is to reduce uncertainty around a winter pickup. Whether it reduces actual time outdoors remains a question for future research.

## Challenge checklist

[Official event](https://codethecure-winter-hackathon.devpost.com/) · [Rules](https://codethecure-winter-hackathon.devpost.com/rules) · [Source](https://github.com/4onv/CurbDash)

- **Category** — Patient Experience & Support. A winter pickup after oncology care, using fictional data and no treatment advice.
- **Abstract** — The text above is under 300 words.
- **Working prototype and source** — Run the two-window exercise in the [README](../README.md). Keep both windows visible. Never test in traffic.
- **Walkthrough** — Separate 90-second captioned MP4, below the three-minute limit. The organizer still needs an accessible video link with the entry.
- **Before submitting** — Check the current event rules, eligibility, project dates, teammate permissions and AI disclosure requirements. The README credits AI assistance. No submission has been made. The listed deadline is January 6, 2027 at 00:00 Eastern in Waterloo. Plan to finish before January 5 ends.

| Judging emphasis | What a judge can verify |
| --- | --- |
| Technical execution · 35% | Drop the driver connection. The rider loses the parking signal. Rejoining restores doors without reasserting an expired arrival. See [tests and measurements](engineering.md#evidence). |
| Feasibility and impact · 30% | Run one Node process with SQLite, two browsers and no external APIs. Reduced uncertainty is a design goal. Outdoor wait time and clinical benefit have not been measured. |
| Relevance · 20% | Door A and door B can mean different winter waits for someone leaving a cancer centre. The rider can stay inside while checking. |
| Category fit · 15% | The patient retains the decision to leave and confirms the meeting. The driver can only report a stop, never act as the rider. |

## Ninety-second walkthrough

| Time | What happens in the recording |
| --- | --- |
| 0–18 s | A rider opens a room. A parked driver joins by link. The rider verifies the number. Use a trusted call in practice. |
| 18–35 s | The rider chooses the clock tower at A. The driver chooses the canopy at B. Parking stays blocked until the driver corrects the selection. |
| 35–41 s | A parking report reaches the rider’s device. The driver can see the receipt before the rider has responded. |
| 41–59 s | The driver browser goes offline. A static landmark guide remains. Watch the rider’s arrival signal expire and stay cleared on reconnection. |
| 59–75 s | The driver reconfirms, the rider responds and the driver opens the event timeline. |
| 75–90 s | The rider confirms the fictional meeting. The driver opens the privacy details. The rider deletes the shared history and both windows return home. |

The silent recording pairs two actual Chromium contexts in real time. Playwright controls the interface, transfers the invitation and number, accepts browser confirmation dialogs and simulates a network outage. The pairing details are masked for the recording. The call and physical reunion are simulated. This is a local demonstration, not footage of people receiving care.

## Design notes

The creators’ written design briefs for [Atiqur Rahaman and Design Monks’ ride booking UI](https://dribbble.com/shots/26940718-Ride-Booking-App-UI) and [Dignexus’s two-sided ride ecosystem](https://dribbble.com/shots/27653745-A-new-ride-booking-ecosystem-designed-for-user-rider) informed the emphasis on visible trip state and a consistent vocabulary for both roles. No source screen or design asset was imported.

The original CurbDash scene uses a winter station palette anchored in the supplied logo. Its ticket-like entry panel opens onto a four-stop route line. The campus diagram connects the letters to landmarks that someone could describe over the phone. The map shows selections only. Tap a landmark or reach its letter with Tab and select it with Enter or Space. Text, letter signs and checkmarks duplicate colour cues. Short selection pulses respect reduced motion.

[Waterloo Wellington cancer centre parking](https://www.wrhn.ca/wwrcp/about-us/parking) and [Canadian Cancer Society transportation programs](https://cancer.ca/en/living-with-cancer/how-we-can-help/transportation) provide local context. [Memorial Sloan Kettering’s patient education](https://www.mskcc.org/pdf/cancer-care/patient-education/managing-your-chemotherapy-side-effects) describes cold sensitivity associated with some cancer care. Pineview and the example events are invented. There is no hospital affiliation or integration.
