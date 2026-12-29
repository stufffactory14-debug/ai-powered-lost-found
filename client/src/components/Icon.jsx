const shapes = {
  dashboard: <><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></>,
  browse: <><path d="M3 8h18M5 8v12h14V8M8 4h8l3 4M9 13h6" /></>,
  lost: <><path d="M20 10c0 5-8 10-8 10S4 15 4 10a8 8 0 1 1 16 0Z" /><path d="M9 10h6" /></>,
  found: <><path d="M20 10c0 5-8 10-8 10S4 15 4 10a8 8 0 1 1 16 0Z" /><path d="M9.5 10l1.5 1.5 3.5-3.5" /></>,
  scan: <><path d="M8 3H5a2 2 0 0 0-2 2v3m13-5h3a2 2 0 0 1 2 2v3M3 16v3a2 2 0 0 0 2 2h3m13-5v3a2 2 0 0 1-2 2h-3M3 12h18" /><path d="M9 8h6m-6 8h6" /></>,
  items: <><path d="m12 3 9 4.5v9L12 21l-9-4.5v-9Zm0 9v9m-9-13.5 9 4.5 9-4.5M7.5 5.25l9 4.5" /></>,
  claims: <><path d="M5 3h9l5 5v13H5zM14 3v6h5M8 13h8m-8 4h6" /></>,
  inbox: <><path d="m3 14 3-9h12l3 9v5H3zM3 14h5l2 3h4l2-3h5" /></>,
  user: <><circle cx="12" cy="8" r="3.5" /><path d="M5 20v-2a7 4 0 0 1 14 0v2" /></>,
  check: <><circle cx="12" cy="12" r="9" /><path d="m8 12 2.5 2.5L16 9" /></>,
  arrow: <path d="M4 12h15m-6-6 6 6-6 6" />,
  diagonal: <path d="M6 18 18 6M8 6h10v10" />,
  back: <path d="M20 12H5m6-6-6 6 6 6" />,
  menu: <path d="M4 6h16M4 12h16M4 18h16" />,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  logout: <><path d="M11 4H5v16h6m2-8h8m-4-4 4 4-4 4" /></>,
  search: <><circle cx="10.5" cy="10.5" r="5.5" /><path d="m15 15 5 5" /></>,
  photo: <><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="8.5" cy="9" r="1.5" /><path d="m4 18 6-6 3 3 3-4 4 6" /></>,
  pin: <><path d="M19 10c0 5-7 10-7 10S5 15 5 10a7 7 0 1 1 14 0Z" /><circle cx="12" cy="10" r="2" /></>,
  lock: <><rect x="5" y="10" width="14" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3" /></>,
};

export default function Icon({ name, size = 20, className }) {
  return (
    <svg aria-hidden="true" className={className} fill="none" focusable="false" height={size} stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7" viewBox="0 0 24 24" width={size}>
      {shapes[name]}
    </svg>
  );
}
