// Pineview is a fictional campus. Pins encode choices, never coordinates.
const stops = {
  A: [134, 184, "Clock tower"],
  B: [433, 126, "Glass canopy"],
  C: [335, 292, "Pine courtyard"],
};
function atlas(doors, role, enabled) {
  const tree = (x, y) => `<use href="#fir" x="${x}" y="${y}"/>`;
  return `<svg class="atlas" viewBox="0 0 560 380" role="group" aria-label="Illustrative campus. A at the west clock tower, B at the east glass canopy, C beside the south pine courtyard.">
 <defs>
 <g id="fir"><ellipse rx="12" ry="6" fill="#a6c9ce"/><path d="M0 -28L-11 -6H-6L-14 1H14L6 -6H11Z" fill="#286766"/><path d="M0 -28L-9 -11L0 -15L9 -11Z" fill="white"/></g>
 <pattern id="snow" width="92" height="65" patternUnits="userSpaceOnUse"><circle cx="8" cy="6" r="2.6" fill="white"/><circle cx="61" cy="52" r="1.6" fill="white"/></pattern>
 <pattern id="glass" width="12" height="12" patternUnits="userSpaceOnUse"><rect width="12" height="12" fill="#a6d5e4" stroke="#5189a5"/></pattern>
 <path id="loop" d="M-15 300H48Q72 300 72 276V89Q72 34 127 34H442Q498 34 498 88V300Q498 347 452 347H192Q163 347 163 319V298Q163 266 135 266H109Q72 266 72 225"/>
 </defs>
 <rect width="560" height="380" fill="#d5e9ed"/>
 <rect width="560" height="380" fill="url(#snow)"/>
 <path fill="#afd6ce" d="M198 256h86v57h-86zM0 54h41v158H0zM525 236h35v134h-35z"/>
 <g fill="none"><use href="#loop" stroke="#fff" stroke-width="55"/><use href="#loop" stroke="#92adbc" stroke-width="39"/><use href="#loop" stroke="#fff" stroke-width="2.5" stroke-dasharray="14 10"/></g>
 <path d="M66 150h11l-5-10zm328-122v12l10-6zm98 168h12l-6 10zM233 340v13l-11-7z" fill="#fff"/>
 <path d="M55 185h35m-35 7h35m-35 7h35m391-86h35m-35 7h35m-35 7h35M338 329v35m7-35v35m7-35v35" stroke="white" stroke-width="4"/>
 <g stroke="#7d9cac" stroke-width="2">
 <path fill="#7798aa" d="M135 109H219V83H390V112H439V226H381V285H290V235H135Z"/>
 <path fill="#f9fcff" d="M135 99H219V73H390V102H439V216H381V275H290V225H135Z"/>
 <path fill="#d9e7ee" d="M147 110h84V85h147v30h49v88h-58v60h-67v-50H147Z"/>
 <path fill="url(#glass)" d="M399 109h57v48h-57zM310 236h47v40h-47z"/>
 <circle cx="171" cy="132" r="18" fill="white"/><path d="M171 119v13l9 6" fill="none" stroke="#142e46" stroke-width="3"/></g>
 <g fill="#345269" text-anchor="middle" font-weight="750" font-size="16" letter-spacing="2"><text x="293" y="151">PINEVIEW</text><text x="293" y="171" font-size="12">CANCER CENTRE</text></g>
 ${[
   [21, 103],
   [26, 139],
   [15, 176],
   [22, 221],
   [112, 95],
   [113, 246],
   [222, 293],
   [252, 302],
   [235, 271],
   [456, 259],
   [420, 275],
   [535, 281],
   [544, 320],
   [21, 362],
   [46, 365],
   [195, 86],
 ]
   .map((p) => tree(...p))
   .join("")}
 <g fill="#12314d" font-size="14" font-weight="700"><text x="18" y="34">↑ N</text><text x="10" y="330">IN</text></g>
 ${Object.entries(stops)
   .map(([letter, [x, y]]) => {
     const rider = doors.rider === letter,
       driver = doors.driver === letter;
     const caption =
       rider && driver ? "Both" : rider ? "Rider" : driver ? "Driver" : "";
     const fill =
       rider && driver
         ? "#096459"
         : rider
           ? "#ad370d"
           : driver
             ? "#154c96"
             : "#243c54";
     return `<g ${enabled ? `class="mapPin" tabindex="0" role="button" aria-label="Choose entrance ${letter}, ${stops[letter][2]}" aria-pressed="${doors[role] === letter}" id="pin${letter}" data-door="${letter}" data-op="door"` : ""} transform="translate(${x} ${y})" text-anchor="middle" fill="white" font-weight="800">
 <circle class="target" r="40" fill="transparent"/>
 ${caption ? `<circle class="halo" r="34" fill="${fill}" opacity=".18"/>` : ""}
 <circle r="23" fill="${fill}" stroke="white" stroke-width="4"/>
 <text y="8" font-size="23">${letter}</text>
 ${caption ? `<rect x="-34" y="22" width="68" height="24" rx="7" fill="${fill}"/><text y="39" font-size="15">${caption}</text>` : ""}</g>`;
   })
   .join("")}</svg>`;
}

const descriptions = {
  created: "opened the room",
  requested: "requested access",
  joined: "verified the driver",
  rotated: "replaced driver access",
  timedOut: "Pairing request expired",
  door: "selected",
  park: "confirmed parking",
  received: "device received the update",
  ack: "is heading to",
  finish: "confirmed pickup at",
  restart: "Server restarted · arrival cleared",
  lost: "Connection interrupted · arrival cleared",
  expired: "Signal expired · arrival cleared",
  cancelled: "cancelled the arrival",
};
function trail(events) {
  return events
    .slice()
    .reverse()
    .map(
      ({ who, t, event, door }) =>
        `<li><time>${new Date(t).toLocaleTimeString("en-GB")}</time><div>${who === "system" ? "" : who === "driver" ? "Driver " : "Rider "}${descriptions[event]}${door ? " · " + door : ""}</div></li>`,
    )
    .join("");
}
function progress(s, matched) {
  const index =
    s.stage === "done"
      ? 4
      : s.stage === "ack"
        ? 3
        : s.stage === "parked"
          ? 2
          : matched
            ? 1
            : 0;
  return (
    '<ol class="steps" aria-label="Pickup steps">' +
    ["Match door", "Confirm stop", "Respond", "Finish"]
      .map(
        (label, i) =>
          `<li class="${index > i ? "passed" : ""}" ${index === i ? 'aria-current="step"' : ""}><b>${index > i ? "✓" : i + 1}</b>${label}</li>`,
      )
      .join("") +
    "</ol>"
  );
}
