import { WireShape } from './physics.js?v=18';

export const SHAPE_OPTIONS = [
  {
    id: WireShape.STRAIGHT,
    label: 'Straight Wire',
    hint: 'Linear current & radial E / circular B',
    svg: `
      <svg viewBox="0 0 38 26" aria-hidden="true">
        <ellipse cx="19" cy="13" rx="13" ry="4.6" fill="none" stroke="#38bdf8" stroke-width="1.4" opacity="0.85"/>
        <rect x="16.4" y="2" width="5.2" height="22" rx="2.4" fill="rgba(186,204,230,0.32)" stroke="rgba(226,232,240,0.6)" stroke-width="0.9"/>
        <circle cx="19" cy="6.8" r="1.7" fill="#f5383d"/>
        <circle cx="19" cy="13" r="1.7" fill="#f5383d"/>
        <circle cx="19" cy="19.2" r="1.7" fill="#f5383d"/>
        <path d="M29.5 11.2 L32.2 13 L29.5 14.8" fill="none" stroke="#73ebff" stroke-width="1.3" stroke-linecap="round"/>
      </svg>
    `,
  },
  {
    id: WireShape.LOOP,
    label: 'Loop',
    hint: 'Single circular current ring',
    svg: `
      <svg viewBox="0 0 38 26" aria-hidden="true">
        <ellipse cx="19" cy="13" rx="6.2" ry="10.2" fill="none" stroke="#38bdf8" stroke-width="1.2" opacity="0.72"/>
        <ellipse cx="19" cy="13" rx="13.5" ry="5.5" fill="none" stroke="rgba(226,232,240,0.8)" stroke-width="2.4"/>
        <circle cx="7.2" cy="14.2" r="1.6" fill="#f5383d"/>
        <circle cx="19" cy="18.4" r="1.6" fill="#f5383d"/>
        <circle cx="30.8" cy="14.2" r="1.6" fill="#f5383d"/>
        <circle cx="19" cy="7.6" r="1.6" fill="#f5383d"/>
      </svg>
    `,
  },
  {
    id: WireShape.COIL,
    label: 'Solenoid',
    hint: 'Helical multi-turn coil & uniform core B',
    svg: `
      <svg viewBox="0 0 38 26" aria-hidden="true">
        <line x1="19" y1="2" x2="19" y2="24" stroke="#38bdf8" stroke-width="1.4" opacity="0.8"/>
        <path d="M12 5.5 C26 4.5, 26 8.5, 12 8.5 C26 8.5, 26 12.5, 12 12.5 C26 12.5, 26 16.5, 12 16.5 C26 16.5, 26 20.5, 12 20.5" fill="none" stroke="#cbd5e1" stroke-width="2.0" stroke-linecap="round"/>
        <circle cx="24.8" cy="6.8" r="1.4" fill="#f5383d"/>
        <circle cx="13.2" cy="10.5" r="1.4" fill="#f5383d"/>
        <circle cx="24.8" cy="14.5" r="1.4" fill="#f5383d"/>
        <circle cx="13.2" cy="18.5" r="1.4" fill="#f5383d"/>
      </svg>
    `,
  },
  {
    id: WireShape.TOROID,
    label: 'Toroid',
    hint: 'Closed donut coil confining B inside',
    svg: `
      <svg viewBox="0 0 38 26" aria-hidden="true">
        <ellipse cx="19" cy="13" rx="13" ry="8.5" fill="none" stroke="#38bdf8" stroke-width="3.2" opacity="0.35"/>
        <ellipse cx="19" cy="13" rx="13" ry="8.5" fill="none" stroke="#73ebff" stroke-width="1.2" stroke-dasharray="2.5 2"/>
        <ellipse cx="19" cy="13" rx="14.8" ry="10.3" fill="none" stroke="#cbd5e1" stroke-width="1.2"/>
        <ellipse cx="19" cy="13" rx="11.0" ry="6.5" fill="none" stroke="#cbd5e1" stroke-width="1.2"/>
        <path d="M19 2.7 L19 6.5 M19 19.5 L19 23.3 M4.2 13 L8 13 M30 13 L33.8 13 M9 6.4 L11.5 8.8 M26.5 17.2 L29 19.6 M29 6.4 L26.5 8.8 M11.5 17.2 L9 19.6" stroke="#e2e8f0" stroke-width="1.35" stroke-linecap="round"/>
      </svg>
    `,
  },
  {
    id: WireShape.BAR_MAGNET,
    label: 'Bar Magnet',
    hint: 'N/S dipole & test-charge launcher',
    svg: `
      <svg viewBox="0 0 38 26" aria-hidden="true">
        <path d="M19 5 C32 5, 32 21, 19 21" fill="none" stroke="#38bdf8" stroke-width="1.2" opacity="0.75"/>
        <path d="M19 5 C6 5, 6 21, 19 21" fill="none" stroke="#38bdf8" stroke-width="1.2" opacity="0.75"/>
        <rect x="14.5" y="3" width="9" height="10" rx="1.2" fill="#eb333d"/>
        <rect x="14.5" y="13" width="9" height="10" rx="1.2" fill="#386bfa"/>
        <text x="19" y="10.3" text-anchor="middle" fill="#fff" font-size="6.8" font-weight="800" font-family="system-ui,sans-serif">N</text>
        <text x="19" y="20.3" text-anchor="middle" fill="#fff" font-size="6.8" font-weight="800" font-family="system-ui,sans-serif">S</text>
      </svg>
    `,
  },
  {
    id: WireShape.MAGNETIC_BOTTLE,
    label: 'Magnetic Bottle',
    hint: 'Mirror trap · B-field & trapped particle',
    svg: `
      <svg viewBox="0 0 38 26" aria-hidden="true">
        <path d="M13 3 C15 8, 9 13, 13 23 M25 3 C23 8, 29 13, 25 23 M19 2 V24" fill="none" stroke="#38bdf8" stroke-width="1.25" stroke-linecap="round"/>
        <ellipse cx="19" cy="6.2" rx="8.5" ry="2.4" fill="none" stroke="#e09040" stroke-width="1.8"/>
        <ellipse cx="19" cy="19.8" rx="8.5" ry="2.4" fill="none" stroke="#e09040" stroke-width="1.8"/>
        <circle cx="19" cy="13" r="2.2" fill="#f5383d" stroke="#fca5a5" stroke-width="0.8"/>
      </svg>
    `,
  },
  {
    id: WireShape.HOLLOW_SPHERE,
    label: 'Concentric Spheres',
    hint: 'Thick shells · 3D & 2D slice · Gauss law',
    svg: `
      <svg viewBox="0 0 38 26" aria-hidden="true">
        <circle cx="19" cy="13" r="10.4" fill="rgba(245,56,61,0.16)" stroke="#fb7185" stroke-width="1.6"/>
        <circle cx="19" cy="13" r="7.0" fill="rgba(66,112,250,0.22)" stroke="#60a5fa" stroke-width="1.6"/>
        <circle cx="19" cy="13" r="3.6" fill="rgba(245,56,61,0.28)" stroke="#fb7185" stroke-width="1.5"/>
        <line x1="29.6" y1="13" x2="35" y2="13" stroke="#4ade80" stroke-width="1.4" stroke-linecap="round"/>
        <line x1="3" y1="13" x2="8.4" y2="13" stroke="#4ade80" stroke-width="1.4" stroke-linecap="round"/>
      </svg>
    `,
  },
  {
    id: WireShape.FLAT_DISK,
    label: 'Flat Disk',
    hint: 'Charged thin disk · E flares at edges',
    svg: `
      <svg viewBox="0 0 38 26" aria-hidden="true">
        <line x1="19" y1="2.5" x2="19" y2="9.5" stroke="#4ade80" stroke-width="1.3" stroke-linecap="round"/>
        <line x1="19" y1="16.5" x2="19" y2="23.5" stroke="#4ade80" stroke-width="1.3" stroke-linecap="round"/>
        <path d="M11 10.2 Q9.5 5 6.5 3.5 M27 10.2 Q28.5 5 31.5 3.5 M11 15.8 Q9.5 21 6.5 22.5 M27 15.8 Q28.5 21 31.5 22.5" fill="none" stroke="#4ade80" stroke-width="1.2" stroke-linecap="round"/>
        <ellipse cx="19" cy="13" rx="12.5" ry="4.2" fill="rgba(245,56,61,0.45)" stroke="#fca5a5" stroke-width="1.2"/>
        <circle cx="13" cy="13" r="1.15" fill="#fff"/>
        <circle cx="19" cy="13" r="1.15" fill="#fff"/>
        <circle cx="25" cy="13" r="1.15" fill="#fff"/>
      </svg>
    `,
  },
  {
    id: WireShape.CAPACITOR,
    label: 'Rectangular Capacitor',
    hint: 'Parallel plates · uniform E inside',
    svg: `
      <svg viewBox="0 0 38 26" aria-hidden="true">
        <line x1="13" y1="8.5" x2="13" y2="17.5" stroke="#4ade80" stroke-width="1.35" stroke-linecap="round"/>
        <line x1="19" y1="8.5" x2="19" y2="17.5" stroke="#4ade80" stroke-width="1.35" stroke-linecap="round"/>
        <line x1="25" y1="8.5" x2="25" y2="17.5" stroke="#4ade80" stroke-width="1.35" stroke-linecap="round"/>
        <path d="M30 7 C35 9 35 17 30 19 M8 7 C3 9 3 17 8 19" fill="none" stroke="#4ade80" stroke-width="1.1" stroke-linecap="round"/>
        <rect x="7" y="4.5" width="24" height="3.2" rx="1.2" fill="rgba(245,56,61,0.7)" stroke="#fca5a5" stroke-width="1"/>
        <rect x="7" y="18.3" width="24" height="3.2" rx="1.2" fill="rgba(66,112,250,0.7)" stroke="#93c5fd" stroke-width="1"/>
      </svg>
    `,
  },
  {
    id: WireShape.CYLINDRICAL_CAPACITOR,
    label: 'Cylindrical Capacitor',
    hint: 'Coaxial shells · 1/r radial E inside',
    svg: `
      <svg viewBox="0 0 38 26" aria-hidden="true">
        <circle cx="19" cy="13" r="10.2" fill="none" stroke="#60a5fa" stroke-width="2.3"/>
        <line x1="19" y1="6.4" x2="19" y2="4.0" stroke="#4ade80" stroke-width="1.25" stroke-linecap="round"/>
        <line x1="19" y1="19.6" x2="19" y2="22.0" stroke="#4ade80" stroke-width="1.25" stroke-linecap="round"/>
        <line x1="12.4" y1="13" x2="10.0" y2="13" stroke="#4ade80" stroke-width="1.25" stroke-linecap="round"/>
        <line x1="25.6" y1="13" x2="28.0" y2="13" stroke="#4ade80" stroke-width="1.25" stroke-linecap="round"/>
        <line x1="14.4" y1="8.4" x2="12.7" y2="6.7" stroke="#4ade80" stroke-width="1.15" stroke-linecap="round"/>
        <line x1="23.6" y1="17.6" x2="25.3" y2="19.3" stroke="#4ade80" stroke-width="1.15" stroke-linecap="round"/>
        <line x1="23.6" y1="8.4" x2="25.3" y2="6.7" stroke="#4ade80" stroke-width="1.15" stroke-linecap="round"/>
        <line x1="14.4" y1="17.6" x2="12.7" y2="19.3" stroke="#4ade80" stroke-width="1.15" stroke-linecap="round"/>
        <circle cx="19" cy="13" r="3.4" fill="#f5383d" stroke="#fca5a5" stroke-width="1"/>
      </svg>
    `,
  },
  {
    id: WireShape.POINT_CHARGE,
    label: 'Single Charge',
    hint: 'Radial E, circular B & RHR axes',
    svg: `
      <svg viewBox="0 0 38 26" aria-hidden="true">
        <line x1="19" y1="2" x2="19" y2="24" stroke="#4ade80" stroke-width="1.2" opacity="0.8"/>
        <line x1="6" y1="13" x2="32" y2="13" stroke="#4ade80" stroke-width="1.2" opacity="0.8"/>
        <line x1="9.5" y1="5.5" x2="28.5" y2="20.5" stroke="#4ade80" stroke-width="1.1" opacity="0.65"/>
        <line x1="28.5" y1="5.5" x2="9.5" y2="20.5" stroke="#4ade80" stroke-width="1.1" opacity="0.65"/>
        <circle cx="19" cy="13" r="5.6" fill="#f5383d" stroke="#fca5a5" stroke-width="1"/>
        <path d="M19 10.3 V15.7 M16.3 13 H21.7" stroke="#fff" stroke-width="1.5" stroke-linecap="round"/>
      </svg>
    `,
  },
  {
    id: WireShape.TWO_CHARGES,
    label: 'Two Static Charges',
    hint: 'Dipole (+/−) or like-sign pair',
    svg: `
      <svg viewBox="0 0 38 26" aria-hidden="true">
        <path d="M12 10.5 Q19 4.5 26 10.5 M12 15.5 Q19 21.5 26 15.5 M14 13 H24" fill="none" stroke="#4ade80" stroke-width="1.2" opacity="0.85"/>
        <circle cx="10.5" cy="13" r="4.8" fill="#f5383d" stroke="#fca5a5" stroke-width="0.9"/>
        <path d="M10.5 10.8 V15.2 M8.3 13 H12.7" stroke="#fff" stroke-width="1.4" stroke-linecap="round"/>
        <circle cx="27.5" cy="13" r="4.8" fill="#4270fa" stroke="#93c5fd" stroke-width="0.9"/>
        <path d="M25.3 13 H29.7" stroke="#fff" stroke-width="1.4" stroke-linecap="round"/>
      </svg>
    `,
  },
  {
    id: WireShape.UNIFORM_FIELD,
    label: 'Uniform Field',
    hint: 'Horizontal E & B · Lorentz drift',
    svg: `
      <svg viewBox="0 0 38 26" aria-hidden="true">
        <line x1="6" y1="7" x2="31" y2="7" stroke="#4ade80" stroke-width="1.35" stroke-linecap="round"/>
        <line x1="6" y1="13" x2="31" y2="13" stroke="#4ade80" stroke-width="1.35" stroke-linecap="round"/>
        <line x1="6" y1="19" x2="31" y2="19" stroke="#4ade80" stroke-width="1.35" stroke-linecap="round"/>
        <path d="M28 5 L32 7 L28 9 M28 11 L32 13 L28 15 M28 17 L32 19 L28 21" fill="none" stroke="#4ade80" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/>
        <circle cx="14" cy="10" r="2.2" fill="none" stroke="#38bdf8" stroke-width="1.1"/>
        <circle cx="14" cy="10" r="0.8" fill="#38bdf8"/>
        <circle cx="22" cy="16" r="2.2" fill="none" stroke="#38bdf8" stroke-width="1.1"/>
        <circle cx="22" cy="16" r="0.8" fill="#38bdf8"/>
      </svg>
    `,
  },
];
