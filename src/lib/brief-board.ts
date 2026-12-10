import { BOARD_DATA } from "@/lib/brief-board-data";

// The design-reference board's choices: checked on the way in (the page is
// open to anybody holding the link), and read back for the brief page.
// Pure, so it is tested.

export type BoardState = {
  likes: Record<string, true>;
  /** mat[reference][piece] = { c: "#hex", p: paletteId } */
  mat: Record<string, Record<string, { c: string; p: string }>>;
  notes: Record<string, string>;
  name: string;
  lang: "en" | "ar";
};

const ITEMS = new Map<number, { room: string; parts: Map<number, { en: string; ar: string }> }>();
for (const room of BOARD_DATA.rooms) {
  for (const item of room.items) {
    ITEMS.set(item.n, { room: room.key, parts: new Map(item.parts.map((p) => [p.id, { en: p.en, ar: p.ar }])) });
  }
}
const ROOMS = new Set<string>(BOARD_DATA.rooms.map((r) => r.key));
const PALS = new Map<string, (typeof BOARD_DATA.pals)[number]>(BOARD_DATA.pals.map((p) => [p.id, p]));
const HEX = /^#[0-9a-f]{6}$/i;

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

/** Only references, pieces, rooms and colours the board has; anything else is dropped. */
export function cleanBoard(value: unknown): BoardState {
  const raw = record(value);
  const likes: BoardState["likes"] = {};
  for (const [n, on] of Object.entries(record(raw.likes))) if (on && ITEMS.has(Number(n))) likes[String(Number(n))] = true;

  const mat: BoardState["mat"] = {};
  for (const [n, pieces] of Object.entries(record(raw.mat))) {
    const item = ITEMS.get(Number(n));
    if (!item) continue;
    const kept: Record<string, { c: string; p: string }> = {};
    for (const [id, entry] of Object.entries(record(pieces))) {
      const e = record(entry);
      if (!item.parts.has(Number(id)) || typeof e.c !== "string" || !HEX.test(e.c)) continue;
      kept[String(Number(id))] = { c: e.c.toLowerCase(), p: typeof e.p === "string" && PALS.has(e.p) ? e.p : "" };
    }
    if (Object.keys(kept).length) mat[String(Number(n))] = kept;
  }

  const notes: BoardState["notes"] = {};
  for (const [room, text] of Object.entries(record(raw.notes))) {
    if (ROOMS.has(room) && typeof text === "string" && text.trim()) notes[room] = text.slice(0, 2000);
  }

  return {
    likes,
    mat,
    notes,
    name: typeof raw.name === "string" ? raw.name.slice(0, 120) : "",
    lang: raw.lang === "ar" ? "ar" : "en",
  };
}

export type BoardColour = { piece: string; hex: string; name: string | null; palette: string | null };
export type BoardRoom = {
  key: string;
  name: string;
  loved: { n: number; caption: string; image: string; colours: BoardColour[] }[];
  note: string | null;
};

/** The picture of reference `n`, as the portal serves it. */
export function boardImage(n: number) {
  return `/brief/refs/${String(n).padStart(2, "0")}.jpg`;
}

function colourName(hex: string, paletteId: string) {
  const pal = PALS.get(paletteId);
  if (!pal) return { name: null, palette: null };
  const at = pal.c.findIndex((c: string) => c.toLowerCase() === hex.toLowerCase());
  return { name: at >= 0 ? pal.nm[at] ?? null : null, palette: pal.en };
}

/** The rooms the client loved something in or wrote about, in the board's order. */
export function readBoard(state: BoardState): BoardRoom[] {
  const rooms: BoardRoom[] = [];
  for (const room of BOARD_DATA.rooms) {
    const loved = room.items
      .filter((item) => state.likes[String(item.n)])
      .map((item) => {
        const chosen = state.mat[String(item.n)] ?? {};
        const colours = item.parts
          .filter((p) => chosen[String(p.id)])
          .map((p) => {
            const e = chosen[String(p.id)];
            return { piece: p.en, hex: e.c, ...colourName(e.c, e.p) };
          });
        return { n: item.n, caption: item.cap, image: boardImage(item.n), colours };
      });
    const note = state.notes[room.key]?.trim() || null;
    if (loved.length || note) rooms.push({ key: room.key, name: room.en, loved, note });
  }
  return rooms;
}

/** How many references the client loved. */
export function lovedCount(state: BoardState) {
  return Object.keys(state.likes).length;
}

/** JSON for inside a <script>: every "<" written as \u003c, so "</script>" in a client's note cannot end it. */
export function bootJson(value: unknown) {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}
