import React from "react";

const paths = {
  map: "M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2z M9 3v16 M15 5v16",
  pin: "M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0 M14.5 10a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0",
  shield: "M12 2l8 3v6c0 6-8 11-8 11S4 17 4 11V5z M9 12l2 2 4-5",
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0 M15 15l6 6",
  plus: "M5 12h14 M12 5v14",
  minus: "M5 12h14",
  close: "M6 6l12 12M6 18L18 6",
  down: "M6 9l6 6 6-6",
  focus: "M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0 M12 1v5m0 12v5M1 12h5m12 0h5 M13 12a1 1 0 1 1-2 0 1 1 0 1 1 2 0",
  compare: "M3 7h17l-4-4 M21 17H4l4 4",
  house: "M3 10l9-7 9 7 M5 9v11h5v-6h4v6h5V9",
  case: "M5 7h14q2 0 2 2v9q0 2-2 2H5q-2 0-2-2V9q0-2 2-2 M9 7V4h6v3 M3 11q9 4 18 0 M12 12v3",
  wallet: "M20 9V7H5a2 2 0 0 1 0-4h12v4 M3 5v13a2 2 0 0 0 2 2h15v-4 M21 11h-5a2 2 0 0 0 0 5h5z",
  book: "M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14",
  heart: "M12 21S2 15 2 8a5.5 5.5 0 0 1 10-3 5.5 5.5 0 0 1 10 3c0 7-10 13-10 13 M9 11h6 M12 8v6",
  people: "M12 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M2 20v-2a6 4 0 0 1 12 0v2 M16 4q6 4 0 8 M17 14q5 1 5 6",
  star: "M6 4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17l-6-4-6 4z",
};
export default function Icon({ name, size = 20, solid = false }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24"
    fill={solid ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.85"
    strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]} /></svg>;
}
