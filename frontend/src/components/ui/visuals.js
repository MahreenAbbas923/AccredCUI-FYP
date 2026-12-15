import { initials } from "../../lib/format";
import { Icon } from "./Icon";

// Soft colours shared by summary cards, card titles, lists and quick links.
export const TONES = {
  blue: { tile: "bg-brand-light text-brand ring-brand/10", wash: "to-brand-light/70", bar: "bg-brand" },
  violet: { tile: "bg-violet-50 text-violet-600 ring-violet-600/10", wash: "to-violet-50/80", bar: "bg-violet-500" },
  amber: { tile: "bg-amber-50 text-amber-600 ring-amber-600/10", wash: "to-amber-50/80", bar: "bg-amber-500" },
  green: { tile: "bg-emerald-50 text-emerald-600 ring-emerald-600/10", wash: "to-emerald-50/80", bar: "bg-emerald-500" },
  red: { tile: "bg-red-50 text-red-600 ring-red-600/10", wash: "to-red-50/80", bar: "bg-red-500" },
  teal: { tile: "bg-cyan-50 text-cyan-700 ring-cyan-700/10", wash: "to-cyan-50/80", bar: "bg-cyan-600" },
  gray: { tile: "bg-slate-100 text-slate-500 ring-slate-500/10", wash: "to-slate-50", bar: "bg-slate-400" },
};

// Icon and colour chosen from a label. The first match wins, so specific words come first.
const LABEL_VISUALS = [
  [/overdue|errors/i, "alert", "red"],
  [/warning/i, "alert", "amber"],
  [/inactive/i, "user", "gray"],
  [/active faculty/i, "userCheck", "green"],
  [/^open$/i, "clock", "amber"],
  [/locked/i, "lock", "red"],
  [/without a dean/i, "building", "blue"],
  [/password|reset/i, "key", "amber"],
  [/last sign-in|deadline/i, "calendar", "amber"],
  [/awaiting/i, "clock", "amber"],
  [/on-time|on time/i, "clock", "teal"],
  [/not allocated|without|limit/i, "alert", "amber"],
  [/allocation|^allocated$|checks passed|^complete$|^done$|status|confirmation/i, "checkCircle", "green"],
  [/submitted/i, "send", "green"],
  [/completion|progress/i, "chart", "teal"],
  [/credit|load|hours/i, "clock", "violet"],
  [/folder/i, "folder", "amber"],
  [/sections/i, "layers", "violet"],
  [/task|open/i, "clipboard", "blue"],
  [/program|designation|coordinator/i, "graduation", "violet"],
  [/course/i, "book", "blue"],
  [/department|facult(y|ies)$/i, "building", "blue"],
  [/role/i, "shield", "violet"],
  [/focal|active|chairm|head|hod|dean/i, "userCheck", "green"],
];

const TITLE_VISUALS = [
  [/quick actions/i, "bolt", "amber"],
  [/activity/i, "history", "violet"],
  [/reminder/i, "clock", "amber"],
  [/per week|trend| by |^by /i, "chart", "blue"],
  [/documents|cdf|clo/i, "file", "blue"],
  [/assessment/i, "clipboard", "violet"],
  [/semester/i, "calendar", "blue"],
  [/edit profile|account details/i, "user", "blue"],
  [/not yet allocated/i, "alert", "amber"],
  [/faculty|users|user list|accounts|committee/i, "users", "blue"],
];

function find(list, label) {
  const match = list.find(([pattern]) => pattern.test(label));
  return match && { icon: match[1], tone: match[2] };
}

export function labelVisual(label) {
  return find(LABEL_VISUALS, String(label)) ?? { icon: "users", tone: "blue" };
}

export function titleVisual(title) {
  return find(TITLE_VISUALS, String(title)) ?? find(LABEL_VISUALS, String(title)) ?? { icon: "list", tone: "blue" };
}

const TILE_SIZES = {
  sm: ["h-7 w-7 rounded-lg", "h-[15px] w-[15px]"],
  md: ["h-8 w-8 rounded-lg", "h-4 w-4"],
  lg: ["h-9 w-9 rounded-lg sm:h-11 sm:w-11 sm:rounded-xl", "h-[18px] w-[18px] sm:h-[22px] sm:w-[22px]"],
};

export function IconTile({ icon, tone = "blue", size = "md", round = false }) {
  const [box, glyph] = TILE_SIZES[size];
  return (
    <span className={`flex shrink-0 items-center justify-center ring-1 ring-inset ${box} ${TONES[tone].tile} ${round ? "!rounded-full" : ""}`}>
      <Icon name={icon} className={glyph} />
    </span>
  );
}

const AVATAR_TONES = ["bg-blue-100 text-blue-800", "bg-violet-100 text-violet-800", "bg-emerald-100 text-emerald-800", "bg-amber-100 text-amber-900", "bg-cyan-100 text-cyan-900", "bg-rose-100 text-rose-800"];

// The initials are drawn by CSS, so the page text stays exactly the person's name.
export function Avatar({ name = "" }) {
  const sum = [...name].reduce((total, letter) => total + letter.charCodeAt(0), 0);
  return (
    <span
      aria-hidden="true"
      data-initials={initials(name)}
      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-bold before:content-[attr(data-initials)] ${AVATAR_TONES[sum % AVATAR_TONES.length]}`}
    />
  );
}

// Ring chart. "label" is drawn by CSS in the middle; the same number is always shown as text next to the ring.
export function Donut({ segments, label, caption, size = 104, thickness = 13 }) {
  const total = segments.reduce((sum, segment) => sum + segment.value, 0);
  const radius = (size - thickness) / 2;
  const length = 2 * Math.PI * radius;
  const shown = segments.filter((segment) => segment.value > 0);
  const gap = shown.length > 1 ? 2 : 0;
  const starts = shown.map((_, index) => shown.slice(0, index).reduce((sum, segment) => sum + (segment.value / total) * length, 0));
  return (
    <span className="relative inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }} aria-hidden="true">
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" strokeWidth={thickness} className="stroke-slate-100" />
        {shown.map((segment, index) => (
          <circle
            key={segment.key ?? index}
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            strokeWidth={thickness}
            className={segment.stroke}
            strokeDasharray={`${Math.max(1, (segment.value / total) * length - gap)} ${length}`}
            strokeDashoffset={-starts[index]}
          />
        ))}
      </svg>
      <span className="absolute inset-0 flex flex-col items-center justify-center leading-none">
        <span data-label={label} className="text-xl font-bold tracking-tight text-slate-900 before:content-[attr(data-label)]" />
        {caption && <span data-label={caption} className="mt-1 text-[10px] font-medium text-slate-500 before:content-[attr(data-label)]" />}
      </span>
    </span>
  );
}
