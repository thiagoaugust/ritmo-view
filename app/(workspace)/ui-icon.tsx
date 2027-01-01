const paths = {
  pulse: "M2 12h5l3-6 4 12 3-6h5",
  sun: "M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4 19 5M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z",
  moon: "M20.9 13.3A9 9 0 0 1 10.7 3.1a9 9 0 1 0 10.2 10.2Z",
  screen: "M3 4h18v12H3zM8 20h8m-4-4v4",
  settings: "M4 7h4m4 0h8M4 17h8m4 0h4M12 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm4 10a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z",
  menu: "M4 6h16M4 12h16M4 18h16",
  sidebar: "M3 4h18v16H3zM9 4v16m7-11-3 3 3 3",
  inbox: "M5 5h14l3 8v6H2v-6zM2 13h6l2 2h4l2-2h6",
  calendar: "M4 6h16v14H4zM8 3v6m8-6v6M4 11h16m-9 4h2",
  folder: "M3 6h6l2 2h10v11H3z",
  habits: "M5 4h14v16H5zM9 12l2 2 4-4",
  chart: "M4 4v16h16M9 16v-4m4 4V8m4 8V6",
  tag: "M20 13l-7 7-9-9V4h7zM8 8h.01",
  training: "M3 12h3m12 0h3M6 8h3v8H6zm9 0h3v8h-3zM9 12h6",
  book: "M12 6C9 4 5 4 3 5v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-2-1-6-1-9 1zm0 0v14",
  flag: "M5 21V4m0 1c5-4 9 4 15 0v10c-6 4-10-4-15 0",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9-5v5l3 2",
  arrow: "M5 12h14m-6-6 6 6-6 6",
  chevron: "m6 9 6 6 6-6",
  ellipsis: "M5 12h.01M12 12h.01M19 12h.01",
  close: "m6 6 12 12M18 6 6 18",
  check: "m5 12 4 4L19 6",
  target: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-5 0a4 4 0 1 1-8 0 4 4 0 0 1 8 0Zm-4 0h.01",
  plus: "M5 12h14m-7-7v14",
  upload: "M4 16v4h16v-4M12 16V4m-5 5 5-5 5 5",
  logout: "M10 4H4v16h6m-1-8h12m-4-4 4 4-4 4",
};

export type IconName = keyof typeof paths;

export function Icon({ name }: { name: IconName }) {
  return <svg className="icon" aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth={name === "ellipsis" ? 3 : 1.75} strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[name]} />
  </svg>;
}
