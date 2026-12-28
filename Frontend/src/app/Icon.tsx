const shapes = {
  menu: <path d="M3 5h18M3 12h18M3 19h18" />,
  close: <path d="m5 5 14 14M19 5 5 19" />,
  'traffic-forecast': <path d="M2 12h5l3-9 4 18 3-9h5" />,
  'model-evaluation': <path d="M3 3v18h18M8 16v-5m5 5V5m5 11V8" />,
  'bandwidth-simulation': <><path d="M2 18a11 11 0 1 1 20 0H2Zm10-4 5-6M6 12h1m5-6v1m6 5h1" /><circle cx="12" cy="14" r="1.3" /></>,
  'prediction-playground': <path d="M8 3h8m-6 0v6L3 20q0 1 1 1h16q1 0 1-1L14 9V3M7 14h10" />,
  table: <><rect x="2" y="4" width="20" height="16" rx="2" /><path d="M2 9h20M2 14h20M9 9v11" /></>,
  info: <><circle cx="12" cy="12" r="10" /><path d="M12 11v6m0-10v.5" /></>,
}

export function Icon({ name }: { name: keyof typeof shapes }) {
  return (
    <svg aria-hidden="true" width="16" height="16" className="shrink-0" viewBox="0 0 24 24"
      fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      {shapes[name]}
    </svg>
  )
}
