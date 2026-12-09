// Small animated SVG illustrations. Motion is CSS (transform/opacity only, see styles.css "Art"),
// so it costs almost nothing and pauses while the screen is dimmed.
const svg = (body, cls = '') => `<svg class="art ${cls}" viewBox="0 0 120 90" aria-hidden="true">${body}</svg>`;
const L = 'stroke="var(--line)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"';
const d = s => `style="animation-delay:${s}s"`;
const bubbles = (pts) => pts.map(([x, y, r, t]) => `<circle class="floaty" ${d(t)} cx="${x}" cy="${y}" r="${r}" fill="#fff" ${L} stroke-width="1.5"/>`).join('');
const sparkle = (x, y, s, t) => `<path class="twinkle" ${d(t)} d="M${x} ${y - s}Q${x} ${y} ${x + s} ${y}Q${x} ${y} ${x} ${y + s}Q${x} ${y} ${x - s} ${y}Q${x} ${y} ${x} ${y - s}Z" fill="var(--p1)"/>`;

export const kitchen = (level = 0) => {
  const n = Math.round(level * 4);
  let dishes = '';
  for (let i = 0; i < n; i++) dishes += `<ellipse cx="${52 + (i % 2) * 3}" cy="${49 - i * 5}" rx="17" ry="3.6" fill="#fff" ${L} stroke-width="2"/>`;
  return svg(`
    <rect x="8" y="56" width="104" height="26" rx="7" fill="#fff" ${L}/>
    <rect x="28" y="50" width="56" height="12" rx="5" fill="var(--p3)" ${L}/>
    <path d="M90 50V28q0-6-6-6h-8v6" fill="none" ${L}/>
    <circle class="drip" cx="76" cy="33" r="2.2" fill="#9ccff2"/>
    ${dishes}
    ${n ? '' : sparkle(56, 40, 6, 0) + sparkle(70, 30, 4, 1.2)}
    ${bubbles([[40, 48, 3, 0], [64, 46, 2.4, 1.3], [50, 47, 2, 2.4]])}
    <rect x="14" y="66" width="18" height="9" rx="3" fill="var(--p2)"/><rect x="88" y="66" width="18" height="9" rx="3" fill="var(--p2)"/>`);
};

export const basket = (fill, color = 'var(--p2)', id = 'b') => {
  const h = 44 * Math.max(0, Math.min(1, fill)), top = 84 - h;
  const heap = h > 1 ? `<g class="wobble"><rect x="18" y="${top + 4}" width="84" height="${h}" fill="${color}"/>
    <circle cx="34" cy="${top + 5}" r="7" fill="${color}"/><circle cx="52" cy="${top + 3}" r="8" fill="${color}"/>
    <circle cx="70" cy="${top + 5}" r="7" fill="${color}"/><circle cx="86" cy="${top + 4}" r="6" fill="${color}"/>
    <path d="M40 ${top + 6}q6-4 12 0M62 ${top + 7}q5-3 10 0" stroke="#fff" stroke-width="2" fill="none" opacity=".7"/></g>` : '';
  return svg(`<defs><clipPath id="clip-${id}"><path d="M21 40h78l-7 44H28z"/></clipPath></defs>
    <path d="M38 40q0-16 22-16t22 16" fill="none" ${L}/>
    <path d="M21 40h78l-7 44H28z" fill="#fff" fill-opacity=".85" ${L}/>
    <g clip-path="url(#clip-${id})">${heap}</g>
    <path d="M24 56h72M26 70h68" stroke="var(--line)" stroke-width="1.5" stroke-dasharray="4 5" opacity=".6"/>
    <path d="M21 40h78l-7 44H28z" fill="none" ${L}/>`);
};

export const living = () => svg(`
  <rect x="16" y="30" width="88" height="30" rx="10" fill="var(--p3)" ${L}/>
  <rect class="bob" x="26" y="38" width="32" height="18" rx="7" fill="#fff" ${L}/>
  <rect class="bob" ${d(-1.5)} x="62" y="38" width="32" height="18" rx="7" fill="#fff" ${L}/>
  <rect x="10" y="44" width="14" height="30" rx="6" fill="var(--p2)" ${L}/><rect x="96" y="44" width="14" height="30" rx="6" fill="var(--p2)" ${L}/>
  <rect x="20" y="56" width="80" height="16" rx="5" fill="#fff" ${L}/>
  <path d="M26 72v8M94 72v8" ${L}/>
  ${sparkle(106, 20, 5, 0.5)}`);

export const bedroom = () => svg(`
  <path d="M12 40v38M108 56v22" ${L}/>
  <rect x="12" y="34" width="14" height="30" rx="5" fill="var(--p2)" ${L}/>
  <rect x="28" y="42" width="24" height="12" rx="6" fill="#fff" ${L}/>
  <path class="breathe" d="M30 56h70q8 0 8 8v8H30z" fill="var(--p3)" ${L}/>
  <rect x="12" y="66" width="96" height="8" rx="3" fill="#fff" ${L}/>
  <text class="floaty" x="62" y="38" font-size="12" font-weight="800" fill="var(--p1)">z</text>
  <text class="floaty" ${d(1.6)} x="72" y="32" font-size="9" font-weight="800" fill="var(--p1)">z</text>`);

export const bathroom = () => svg(`
  <ellipse cx="38" cy="30" rx="16" ry="20" fill="var(--p3)" ${L}/>
  ${sparkle(32, 22, 5, 0)}${sparkle(44, 34, 3.5, 1)}
  <path d="M22 58h32v6q0 10-16 10t-16-10z" fill="#fff" ${L}/><path d="M38 58v-6" ${L}/>
  <path d="M66 50h44v10q0 18-22 18t-22-18z" fill="#fff" ${L}/><path d="M72 50V36q0-6 6-6" fill="none" ${L}/>
  ${bubbles([[80, 48, 3.5, 0], [92, 46, 2.5, 1.4], [100, 49, 2, 2.6], [86, 47, 2, 3.4]])}`);

export const trash = () => svg(`
  <path d="M38 34h44l-5 46H43z" fill="#fff" ${L}/>
  <path d="M50 42v30M60 42v30M70 42v30" stroke="var(--p2)" stroke-width="3" stroke-linecap="round"/>
  <g class="lid"><rect x="34" y="26" width="52" height="8" rx="3" fill="var(--p2)" ${L}/><path d="M54 26q6-6 12 0" fill="none" ${L}/></g>
  ${sparkle(94, 30, 5, 0.3)}${sparkle(26, 46, 4, 1.6)}`);

export const gym = () => svg(`
  <path d="M18 80V30M102 80V30M18 48h84M18 70h84" ${L}/>
  <g fill="var(--p2)" ${L} stroke-width="2"><rect x="30" y="62" width="8" height="12" rx="2"/><rect x="50" y="62" width="8" height="12" rx="2"/><rect x="70" y="62" width="8" height="12" rx="2"/><rect x="86" y="62" width="8" height="12" rx="2"/></g>
  <g class="lift"><path d="M36 38h48" ${L}/><rect x="28" y="30" width="10" height="16" rx="3" fill="var(--p1)" ${L} stroke-width="2"/><rect x="82" y="30" width="10" height="16" rx="3" fill="var(--p1)" ${L} stroke-width="2"/></g>`);

export const garage = () => svg(`
  <path d="M14 82V36l46-22 46 22v46" fill="var(--p3)" fill-opacity=".6" ${L}/>
  <path d="M26 82V48h68v34" fill="#fff" ${L}/>
  <path d="M26 58h68M26 70h68" stroke="var(--line)" stroke-width="1.5" opacity=".5"/>
  <rect x="32" y="62" width="14" height="10" rx="2" fill="var(--p2)" ${L} stroke-width="2"/><rect x="50" y="64" width="10" height="8" rx="2" fill="var(--p1)" ${L} stroke-width="2"/>
  <path d="M70 72V60h6l2 3v9z" fill="#fff" ${L} stroke-width="2"/>
  <g class="swing" ${d(-0.5)}><path d="M86 40v32" ${L}/><path d="M80 72h12l3 10H77z" fill="var(--p2)" ${L} stroke-width="2"/></g>`);

const CAR = {
  jeep: { body: 'M10 58V42h18l6-16h48v16h26v16z', win: 'M38 30h18v12H33zM60 30h18v12H60z', fender: true },
  hatchback: { body: 'M10 58q0-12 12-14l26-14q10-4 26-2l30 16q6 2 6 14z', win: 'M44 42l8-9q8-3 16-2v11zM72 31q6 0 12 3l12 8H72z' },
  sedan: { body: 'M8 58v-9q2-5 14-6l16-12h40l16 12q14 1 16 7v8z', win: 'M42 34h16v9H32zM62 34h14l10 9H62z' },
  suv: { body: 'M8 58V44q0-4 6-4l14-13h70q6 0 6 6v25z', win: 'M32 31h20v10H24zM56 31h18v10H56zM78 31h18v10H78z' },
  truck: { body: 'M8 58V44l10-2 10-15h30v17h54v14z', win: 'M32 31h22v11H24z' },
};
// Real-model side views (front faces right). Wheels: big off-road tires on the Jeep, small aero hubcaps on the Prius.
const tire = (x, y, r, rim) => `<g transform="translate(${x} ${y})"><circle r="${r}" fill="#24242a"/><circle r="${r - 2}" fill="none" stroke="#3a3a42" stroke-width="1.2"/>${rim}</g>`;
const JEEP = (body, top) => `
  <circle cx="11" cy="44" r="9" fill="#24242a"/><circle cx="11" cy="44" r="4" fill="#6b6b74"/>
  <path d="M15 62V20h62l3 22h26q3 0 3 3v14q0 3-3 3z" fill="${body}" stroke="rgba(0,0,0,.3)" stroke-width="1.2" stroke-linejoin="round"/>
  <path d="M15 20h62l3 22H15z" fill="${top}"/>
  <path d="M19 24h15v15H19zM38 24h16v15H38zM58 24h16v15H58z" fill="#d8ecf8"/>
  <path d="M36 44v17M56 44v17" stroke="rgba(0,0,0,.28)" stroke-width="1"/>
  <path d="M48 47h5M68 47h5" stroke="rgba(0,0,0,.45)" stroke-width="1.6" stroke-linecap="round"/>
  <path d="M75 36h5v4h-5z" fill="${top}"/>
  <path d="M108 44v16" stroke="rgba(0,0,0,.35)" stroke-width="1"/>
  <circle cx="105" cy="48" r="2.6" fill="#fff6c8" stroke="rgba(0,0,0,.3)" stroke-width=".8"/>
  <path d="M17 62l4-10h22l4 10zM77 62l4-10h22l4 10z" fill="#1c1c21"/>
  <path d="M47 61h30v4H47z" fill="#1c1c21"/>
  ${tire(32, 68, 12, '<g class="spin"><circle r="5.5" fill="#9a9aa3"/><path d="M0-5.5V5.5M-5.5 0H5.5" stroke="#5a5a62" stroke-width="1.6"/></g>')}
  ${tire(92, 68, 12, '<g class="spin"><circle r="5.5" fill="#9a9aa3"/><path d="M0-5.5V5.5M-5.5 0H5.5" stroke="#5a5a62" stroke-width="1.6"/></g>')}`;
const PRIUS_ART = body => `
  <path d="M14 60V44q1-7 6-9l4-1q16-7 30-10 6-1 10 0 12 8 26 19 16 3 22 7 3 3 2 7l-1 3q0 2-2 2H16q-2 0-2-2z" fill="${body}" stroke="rgba(0,0,0,.35)" stroke-width="1.2" stroke-linejoin="round"/>
  <path d="M87 43Q76 34 64 26.5h-7V43zM55 26.5q-12 1.5-25 9.5v5l25 2z" fill="#cfe6f5"/>
  <path d="M13 36.5q5-2 12-2.5" stroke="#111114" stroke-width="2.8" stroke-linecap="round" fill="none"/>
  <path d="M14.5 38.5h5l-3 8h-2z" fill="#e0404f"/>
  <path d="M100 49q8 1 13.5 4.5l-.5 2.5q-6-3-13.5-4.5z" fill="#eaf4ff"/>
  <path d="M20 47q40-4 80 0" stroke="rgba(255,255,255,.2)" stroke-width="1.2" fill="none"/>
  <path d="M44 47.5h5M70 48h5" stroke="rgba(255,255,255,.4)" stroke-width="1.6" stroke-linecap="round"/>
  ${tire(30, 66, 10, '<g class="spin"><circle r="6" fill="#c9ccd2"/><path d="M0-6v3M5.7-1.9l-2.9.9M3.5 4.9l-1.8-2.4M-3.5 4.9l1.8-2.4M-5.7-1.9l2.9.9" stroke="#6a6d75" stroke-width="1.6"/></g>')}
  ${tire(92, 66, 10, '<g class="spin"><circle r="6" fill="#c9ccd2"/><path d="M0-6v3M5.7-1.9l-2.9.9M3.5 4.9l-1.8-2.4M-3.5 4.9l1.8-2.4M-5.7-1.9l2.9.9" stroke="#6a6d75" stroke-width="1.6"/></g>')}`;
export const car = (style = 'jeep', body = '#7A1F2B', trim = '#1E1E22') => {
  if (style === 'jeep' || style === 'prius') return svg(`<path class="road" d="M0 84h120" stroke="var(--p2)" stroke-width="3" stroke-dasharray="10 8"/>
    <ellipse cx="62" cy="80" rx="50" ry="3" fill="rgba(0,0,0,.08)"/><g class="bob">${style === 'jeep' ? JEEP(body, trim) : PRIUS_ART(body)}</g>`);
  const c = CAR[style] || CAR.jeep;
  const wheel = x => `<g transform="translate(${x} 62)"><circle r="11" fill="#2a2a30"/><g class="spin"><circle r="5" fill="#ddd"/><path d="M0-5v10M-5 0h10" stroke="#888" stroke-width="1.5"/></g></g>`;
  return svg(`
    <path class="road" d="M0 84h120" stroke="var(--p2)" stroke-width="3" stroke-dasharray="10 8"/>
    <g class="bob">
      ${style === 'jeep' ? `<circle cx="7" cy="46" r="7" fill="${trim}"/>` : ''}
      <path d="${c.body}" fill="${body}" ${L} stroke="rgba(0,0,0,.25)"/>
      <path d="${c.win}" fill="#e9f5ff" opacity=".9"/>
      ${c.fender ? `<path d="M18 58q0-15 14-15t14 15M74 58q0-15 14-15t14 15" fill="${trim}"/>` : `<rect x="6" y="54" width="10" height="5" rx="2" fill="${trim}"/><rect x="104" y="54" width="10" height="5" rx="2" fill="${trim}"/>`}
      <rect x="${style === 'jeep' ? 100 : 102}" y="${style === 'jeep' ? 44 : 47}" width="6" height="4" rx="1.5" fill="#fff6c8"/>
    </g>
    ${wheel(32)}${wheel(88)}`);
};

export const plant = (water = 1) => svg(`
  <g class="sway">
    <path d="M50 52q-18-8-20-26 16 2 20 26z" fill="#9fd8a8" ${L} stroke-width="2"/>
    <path d="M52 52q4-22 22-30 0 20-22 30z" fill="#bfe8c5" ${L} stroke-width="2"/>
    <path d="M51 52q-2-24 8-36 8 16-8 36z" fill="#8ccf97" ${L} stroke-width="2"/>
  </g>
  <path d="M32 52h40l-5 30H37z" fill="var(--p2)" ${L}/><rect x="30" y="50" width="44" height="7" rx="3" fill="var(--p1)" ${L} stroke-width="2"/>
  ${droplet(water, 96, 40)}`);

export const droplet = (level, x = 60, y = 45, id = Math.random().toString(36).slice(2)) => {
  const h = 30 * Math.max(0, Math.min(1, level));
  return `<g transform="translate(${x - 12} ${y - 20})"><defs><clipPath id="dp-${id}"><path d="M12 0q12 16 12 24a12 12 0 0 1-24 0q0-8 12-24z"/></clipPath></defs>
    <path d="M12 0q12 16 12 24a12 12 0 0 1-24 0q0-8 12-24z" fill="#fff"/>
    <rect clip-path="url(#dp-${id})" x="0" y="${36 - h}" width="24" height="${h}" fill="#8ec9f5"/>
    <path d="M12 0q12 16 12 24a12 12 0 0 1-24 0q0-8 12-24z" fill="none" ${L} stroke-width="2"/></g>`;
};

export const groceries = () => svg(`
  <rect class="bob" x="44" y="16" width="8" height="30" rx="4" fill="#f4d29c" ${L} stroke-width="2" transform="rotate(-12 48 30)"/>
  <circle class="bob" ${d(-1)} cx="70" cy="30" r="9" fill="var(--p1)" ${L} stroke-width="2"/>
  <path class="sway" d="M60 26q-4-10 6-12-1 9-6 12z" fill="#9fd8a8"/>
  <path d="M28 36h64l-6 46H34z" fill="#fff" ${L}/>
  <path d="M46 36q0-12 14-12t14 12" fill="none" ${L}/>
  <rect x="40" y="52" width="40" height="14" rx="5" fill="var(--p3)"/>`);

export const budget = () => svg(`
  <rect x="58" y="14" width="40" height="52" rx="4" fill="#fff" ${L}/>
  <path d="M66 26h24M66 34h18M66 42h22M66 50h14" stroke="var(--p2)" stroke-width="3" stroke-linecap="round"/>
  <rect x="16" y="40" width="62" height="38" rx="8" fill="var(--p2)" ${L}/>
  <rect x="56" y="52" width="24" height="14" rx="5" fill="var(--p3)" ${L} stroke-width="2"/>
  <ellipse class="flip" cx="98" cy="70" rx="9" ry="9" fill="#ffd77a" ${L} stroke-width="2"/>`);

export const calendar = (day = new Date().getDate()) => svg(`
  <rect x="26" y="18" width="68" height="62" rx="9" fill="#fff" ${L}/>
  <path d="M26 30q0-12 12-12h44q12 0 12 12v6H26z" fill="var(--p1)"/>
  <path d="M42 12v12M78 12v12" ${L}/>
  <text x="60" y="68" text-anchor="middle" font-size="26" font-weight="800" fill="var(--ink)">${day}</text>
  <path class="pageflip" d="M26 36h68v6H26z" fill="var(--p3)"/>`);

export const reminders = () => svg(`
  <g class="swing"><path d="M60 14v6" ${L}/><path d="M42 60V44q0-18 18-18t18 18v16l6 8H36z" fill="var(--p2)" ${L}/><circle cx="60" cy="72" r="5" fill="var(--p1)" ${L} stroke-width="2"/></g>
  ${sparkle(92, 28, 5, 0)}${sparkle(28, 34, 4, 1.4)}`);

// The app mark: Peter's and Kiyara's pillars joined by the shared split bar (icons/icon.svg is the same drawing).
export const mark = (cls = '') => `<svg class="mark ${cls}" viewBox="0 0 64 64" aria-hidden="true">
  <rect x="12" y="6" width="12" height="52" rx="6" fill="var(--peter)"/><rect x="40" y="6" width="12" height="52" rx="6" fill="var(--kiara)"/>
  <g stroke="var(--mark-cut)" stroke-width="3" paint-order="stroke"><path d="M10 24h21v14H10a7 7 0 0 1 0-14z" fill="var(--peter)"/><path d="M33 24h21a7 7 0 0 1 0 14H33z" fill="var(--kiara)"/></g></svg>`;

// Notes: a pinned sticky note with a little heart.
export const notes = () => svg(`
  <g class="wobble"><path d="M34 18h52v46l-12 12H34z" fill="#FFF3B8" ${L} stroke-width="2"/><path d="M74 76V64h12" fill="#F5E08A" ${L} stroke-width="2"/>
  <path d="M42 32h34M42 42h28M42 52h20" stroke="#D9B95A" stroke-width="3" stroke-linecap="round"/></g>
  <circle cx="60" cy="18" r="5" fill="var(--p1)" ${L} stroke-width="2"/>
  <path class="twinkle" d="M84 30q-6-6-10 0-4 6 10 14 14-8 10-14-4-6-10 0z" fill="var(--deep)"/>`);

export const SECTION_ART = { notes, kitchen, living, bedroom, bathroom, trash, gym, garage, groceries, budget, calendar, reminders,
  laundry: () => basket(0.6, 'var(--p2)', 'tile'), plants: () => plant(0.7), car: () => car() };
