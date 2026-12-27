import { entrances } from "./landmarks.js";
const tones = ["#163e52", "#235660", "#336975"];
function evergreens() {
  const rows = [
    [18, 86, 1],
    [45, 84, 0.71],
    [8, 112, 0.82],
    [608, 57, 1.06],
    [632, 76, 0.74],
    [567, 308, 1.22],
    [602, 300, 0.93],
    [628, 328, 1.3],
    [584, 337, 0.94],
    [163, 267, 0.8],
    [190, 280, 1.1],
    [218, 290, 0.67],
    [301, 274, 0.8],
    [320, 285, 0.65],
    [485, 246, 0.91],
    [466, 257, 0.62],
    [119, 294, 0.79],
    [24, 274, 0.85],
    [10, 294, 1.1],
    [94, 54, 0.7],
    [125, 42, 0.86],
    [492, 47, 0.74],
    [459, 38, 0.65],
    [372, 44, 0.85],
    [400, 45, 0.68],
  ];
  return rows
    .map(
      ([x, y, s], i) =>
        `<use href="#pine" transform="translate(${x} ${y}) scale(${s})" fill="${tones[i % 3]}"/>`,
    )
    .join("");
}
function panes(x, y, n, rows, w, h) {
  return Array.from({ length: rows }, (_, r) =>
    Array.from({ length: n }, (_, i) => {
      const tint =
        (i * 5 + r * 3) % 9 < 2
          ? "#ffc772"
          : (i + r) % 2
            ? "#5c8497"
            : "#779bab";
      return `<rect x="${x + i * w}" y="${y + r * h}" width="${w - 3}" height="${h - 4}" rx=".8" fill="${tint}"/>`;
    }).join(""),
  ).join("");
}
export function atlas(doors, role, enabled, unavailable) {
  return `<svg class="atlas" viewBox="0 0 640 375" role="group" aria-label="Fictional campus. West clock tower A, east glass canopy B, south pine courtyard C.">
 <defs>
  <pattern id="hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(25)"><path d="M0 0V7" stroke="#8ca9b9" stroke-width="2"/></pattern>
  <pattern id="grid" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M0 20V0H20" fill="none" stroke="#9bbac4" opacity=".38" stroke-width="1.2"/></pattern>
  <pattern id="glass" width="14" height="48" patternUnits="userSpaceOnUse"><rect width="14" height="48" fill="#528195"/><path d="M1 0V48M0 26H14M0 5H14" stroke="#c6e0e6" stroke-width="1.5"/><path d="M0 28L14 23V36L0 41Z" fill="#93c5d2"/></pattern>
  <g id="pine">
   <path d="M0 0L25 -4 8 -9 -9 -6Z" fill="#7096a4" opacity=".36"/>
   <path d="M-2 -11H2V0H-2Z" fill="#244659"/>
   <path d="M0 -53L-11 -28H-7L-16 -16H-10L-19 -6L0 -2 18 -6 10 -16H15L7 -28H11Z"/>
   <path d="M0 -53L-10 -28 -2 -32 6 -28ZM-7 -25L-15 -16 -6 -17 3 -22 -5 -21ZM-11 -13L-18 -6 -9 -8 -4 -13Z" fill="#fbfcf6"/>
  </g>
  <path id="road" d="M-10 343H59Q88 343 88 312V81Q88 26 146 26H529Q586 26 586 80V278Q586 333 523 333H220Q174 333 157 316L93 253"/>
 </defs>
 <rect width="640" height="375" fill="#d9e8ea"/>
 <rect width="640" height="375" fill="url(#grid)"/>
 <path d="M0 0H155L0 143ZM500 375L640 249V375ZM0 259L50 226V294H0Z" fill="#bed8d8"/>
 <g stroke-linejoin="round" fill="none">
 <use href="#road" stroke="#fdfbf2" stroke-width="54"/><use href="#road" stroke="#91aeb9" stroke-width="44"/><use href="#road" stroke="#657f91" stroke-width="36"/><use href="#road" stroke="#d4e0e4" stroke-width="2.2" stroke-dasharray="18 11"/>
 <path d="M116 110V209M558 85V189M342 305H465" stroke="#da731c" stroke-width="6"/>
 </g>
 <g fill="#fff9e7"><path d="M81 102L88 90 95 102H90V116H86V102ZM311 19L323 26 311 33V28H297V24H311ZM579 228L586 240 593 228H588V214H584V228ZM257 326L245 333 257 340V335H271V331H257Z"/></g>
 <g fill="none" stroke="#f4f6f1" stroke-width="4" stroke-dasharray="5 4"><path d="M65 212H109M564 183H606M338 313V353" stroke-width="22"/></g>
 <path d="M144 209L255 106 457 90 538 168 436 277H214Z" fill="#6d93a5" opacity=".28"/>
 <g fill="#f4fbfa" stroke="#9ebac5" stroke-width="2">
  <path d="M127 173H221V232H127ZM448 122H549V182H448ZM355 235H437V298H355Z"/>
 </g>
 <g fill="url(#hatch)"><path d="M125 180H166V213H125ZM509 126H549V173H509ZM373 251H421V299H373Z"/></g>
 <g stroke-linejoin="round">
 <!-- North wing. White roofs, raised mechanical housings and a recessed facade. -->
 <path d="M208 93H386V181H208Z" fill="#28475c"/>
 <path d="M386 93L426 56V141L386 181Z" fill="#507486"/>
 ${panes(217, 104, 14, 4, 12, 18)}
 <path d="M203 98L247 55H429L387 98Z" fill="#fdfcf8" stroke="#86a5b3" stroke-width="2"/>
 <path d="M218 92L248 63H410L382 92Z" fill="#d6e6ea"/>
 <path d="M248 85V74H291V85ZM320 81V70H368V81Z" fill="#627e8b"/>
 <path d="M248 74L258 66H300L291 74ZM320 70L329 62H377L368 70Z" fill="#fff"/>
 <!-- Glazed atrium and the cantilevered east canopy. -->
 <path d="M385 123H465V210H385Z" fill="url(#glass)"/>
 <path d="M465 123L505 88V175L465 210Z" fill="#30526a"/>
 <path d="M381 122L424 85H510L466 122Z" fill="#e9f7fa" stroke="#789eb1" stroke-width="3"/>
 <path d="M395 117L427 91H491L462 117Z" fill="#92bbc9"/>
 <path d="M411 117L442 91M428 117L459 91M446 117L477 91" stroke="#fff" stroke-width="3"/>
 <path d="M474 144V193M518 144V187M528 132V176" stroke="#315069" stroke-width="4"/>
 <path d="M457 146L484 120H541L514 146Z" fill="#7bc3d5" stroke="#fafbf9" stroke-width="4"/>
 <path d="M469 146L495 120M483 146L509 120M497 146L523 120" stroke="#fff" stroke-width="2"/>
 <path d="M458 148H515L541 123" fill="none" stroke="#285976" stroke-width="5"/>
 <!-- South wing -->
 <path d="M191 169H398V244H191Z" fill="#33596c"/>
 <path d="M398 169L436 135V207L398 244Z" fill="#1e4058"/>
 <path d="M185 171L225 132H442L399 171Z" fill="#fcfcf7" stroke="#84a5b3" stroke-width="2"/>
 <path d="M204 165L230 140H420L395 165Z" fill="#d9e8ec"/>
 <path d="M236 151L244 144H273L266 151V158H236Z" fill="#8fb1c1"/>
 <path d="M236 151L244 144H273L266 151Z" fill="white"/>
 ${panes(200, 207, 16, 2, 12, 18)}
 <text x="299" y="195" text-anchor="middle" font-size="18" letter-spacing="4" font-weight="800" fill="white">PINEVIEW</text>
 <path d="M352 233H404V252H352Z" fill="url(#glass)"/><path d="M347 233L360 219H417L405 233Z" fill="#f7fcfb"/>
 <path d="M347 235H405L417 221" stroke="#176150" stroke-width="6" fill="none"/>
 <!-- Brick west clock tower, visible independently of a pin. -->
 <path d="M150 105H208V220H150Z" fill="#b85632"/>
 <path d="M208 105L231 82V200L208 220Z" fill="#763e34"/>
 <path d="M145 105L170 79H235L209 105Z" fill="#fdfbf6" stroke="#6e96a8" stroke-width="2"/>
 <path d="M149 108H208M149 158H208" stroke="#f7c393" stroke-width="5"/>
 <circle cx="179" cy="132" r="20" fill="#fff8e7" stroke="#243a4e" stroke-width="3"/>
 <path d="M179 118V132L190 137" fill="none" stroke="#192e46" stroke-width="3.8" stroke-linecap="round"/>
 ${panes(159, 168, 4, 2, 11, 17)}
 <path d="M144 195H189V223H144Z" fill="url(#glass)"/>
 <path d="M134 194L147 183H201L190 194Z" fill="#fffaf1"/><path d="M134 196H190L201 185" stroke="#b94118" stroke-width="6" fill="none"/>
 </g>
 ${evergreens()}
 <path d="M33 158L24 186 33 181 42 186Z" fill="#18394c"/><text x="33" y="207" text-anchor="middle" font-weight="900" font-size="17" fill="#18394c">N</text>
 ${Object.entries(entrances)
   .map(([letter, stop]) => {
     const { x, y } = stop;
     const rider = doors.rider === letter,
       driver = doors.driver === letter,
       closed = unavailable.includes(letter);
     const caption = closed
       ? "Closed"
       : rider && driver
         ? "Both"
         : rider
           ? "Rider"
           : driver
             ? "Driver"
             : "";
     const fill = closed
       ? "#514e4d"
       : rider && driver
         ? "#006253"
         : rider
           ? "#ae390c"
           : driver
             ? "#174e9c"
             : "#102c43";
     const control =
       enabled && !closed
         ? `class="mapPin" tabindex="0" role="button" aria-label="Choose entrance ${letter}, ${stop.landmark}${caption ? ", selected by " + caption.toLowerCase() : ""}" aria-pressed="${doors[role] === letter}" id="pin${letter}" data-door="${letter}" data-op="door"`
         : `role="img" aria-label="${letter} · ${stop.landmark} ${caption}"`;
     return `<g ${control} transform="translate(${x} ${y})" text-anchor="middle" fill="#fff" font-weight="800">
 <rect class="target" x="-50" y="-46" width="100" height="104" rx="22" fill="transparent"/>
 ${caption && !closed ? `<circle class="halo" r="42" fill="${fill}" opacity=".21"/>` : ""}
 <circle r="33" cy="3" fill="#102c43" opacity=".28"/>
 <circle r="32" fill="${fill}" stroke="white" stroke-width="5"/>
 <text y="11" font-size="34">${letter}</text>
 ${caption ? `<rect x="-48" y="26" width="96" height="35" rx="7" fill="${fill}" stroke="#fff" stroke-width="2"/><text y="51" font-size="23">${caption}</text>` : ""}</g>`;
   })
   .join("")}</svg>`;
}

export const descriptions = {
  closed: "Entrance taken out of service",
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
export function trail(events) {
  return events
    .slice()
    .reverse()
    .map(
      ({ who, t, event, door }) =>
        `<li><time>${new Date(t).toLocaleTimeString("en-GB")}</time><div>${who === "system" ? "" : who === "driver" ? "Driver " : "Rider "}${descriptions[event]}${door ? " · " + door + " · " + entrances[door].landmark : ""}</div></li>`,
    )
    .join("");
}
export function progress(s, matched) {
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
