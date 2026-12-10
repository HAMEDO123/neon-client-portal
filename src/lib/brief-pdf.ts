import { rgb, type PDFDocument, type PDFFont, type PDFPage, type RGB } from "pdf-lib";
import { SPACE_LABELS } from "@/lib/brief-bank";
import { directionOf, photosOf, progressOf, readAnswers, spaceTypeOf, type BriefAnswers } from "@/lib/brief";
import { drawLine, INK, loadImage, MUTED, pdfDownload, startPdf } from "@/lib/gallery-pdf";
import { inParallel } from "@/lib/gallery-pdf-cache";
import { cleanBoard, lovedCount, readBoard } from "@/lib/brief-board";

// A client's style brief as one PDF to download and keep (asked for
// 2026-12-09: "اعطيني PDF ملخص فيه"): the facts and the design direction on
// top, a board of every picture they picked or uploaded, then every answer
// under its section, then the design-references link's choices on pages of
// their own (2026-12-10). Served to the manager (/admin/briefs/[id]/brief.pdf) and
// the team (/employee/briefs/[id]/brief.pdf); not "use server", both routes check.

const W = 595; // A4 portrait, in points
const H = 842;
const M = 44;
const CLAY = rgb(0.6, 0.35, 0.3);
const LINE = rgb(0.88, 0.86, 0.84);

export type BriefPdfInput = {
  clientName: string;
  clientPhone: string | null;
  spaceType: string;
  answers: unknown;
  submittedAt: Date | null;
  createdAt: Date;
  projectName: string | null;
  /** StyleBrief.board — the design-references link's choices, if any. */
  board?: unknown;
  boardAt?: Date | null;
};

type Cursor = { page: PDFPage; y: number };

/** Words to lines no wider than `width`. Text Helvetica cannot measure (Arabic) is cut by length instead. */
function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const out: string[] = [];
  for (const para of text.split(/\r?\n/)) {
    const words = para.split(/\s+/).filter(Boolean);
    let line = "";
    for (const word of words) {
      const next = line ? `${line} ${word}` : word;
      let fits: boolean;
      try {
        fits = font.widthOfTextAtSize(next, size) <= width;
      } catch {
        fits = next.length <= Math.floor(width / (size * 0.5));
      }
      if (fits || !line) line = next;
      else {
        out.push(line);
        line = word;
      }
    }
    if (line) out.push(line);
  }
  return out;
}

export async function buildBriefPdf(brief: BriefPdfInput) {
  const type = spaceTypeOf(brief.spaceType);
  const answers = (brief.answers ?? {}) as BriefAnswers;
  const groups = readAnswers(type, answers);
  const direction = directionOf(type, answers);
  const { done, total } = progressOf(type, answers);
  const { pdf, fonts } = await startPdf(`Style brief — ${brief.clientName}`, "NEON client style brief");

  const newPage = (): Cursor => ({ page: pdf.addPage([W, H]), y: H - M });
  let at = newPage();
  const room = (needed: number) => {
    if (at.y - needed < M) at = newPage();
  };
  const text = async (value: string, size: number, opts: { x?: number; bold?: boolean; color?: RGB } = {}) => {
    await drawLine(pdf as PDFDocument, at.page, value, {
      x: opts.x ?? M,
      y: at.y,
      size,
      font: opts.bold ? fonts.bold : fonts.regular,
      color: opts.color ?? INK,
      bold: opts.bold,
    });
  };

  // ── Header ───────────────────────────────────────────────────────────────
  await text("NEON", 11, { bold: true, color: CLAY });
  at.y -= 30;
  await text(brief.clientName, 24, { bold: true });
  at.y -= 20;
  const when = brief.submittedAt ?? brief.createdAt;
  const facts = [
    SPACE_LABELS[type].en,
    brief.projectName,
    `${brief.submittedAt ? "Finished" : "Started"} ${when.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Amman" })}`,
    `${done} of ${total} answered`,
  ].filter(Boolean);
  await text(facts.join("  ·  "), 10, { color: MUTED });
  at.y -= 14;
  at.page.drawLine({ start: { x: M, y: at.y }, end: { x: W - M, y: at.y }, thickness: 1, color: LINE });
  at.y -= 26;

  // ── Design direction ─────────────────────────────────────────────────────
  if (direction.length) {
    await text("Design direction", 14, { bold: true });
    at.y -= 20;
    for (const line of direction) {
      const rows = wrap(line.value, fonts.bold, 10.5, W - M * 2 - 90);
      room(rows.length * 15 + 4);
      await text(line.label, 10.5, { color: MUTED });
      for (const row of rows) {
        await text(row, 10.5, { x: M + 90, bold: true });
        at.y -= 15;
      }
      at.y -= 2;
    }
    at.y -= 14;
  }

  // ── Board: every picture picked, then the client's own ──────────────────
  const tiles = [
    ...groups.flatMap((g) => g.items.flatMap((item) => item.chosen.filter((c) => c.image).map((c) => ({ src: c.image!, label: c.en, note: item.question.en })))),
    ...photosOf(answers).map((src) => ({ src, label: "Their own picture", note: "Uploaded by the client" })),
  ];
  if (tiles.length) {
    const images = await inParallel(tiles, 8, (t) => loadImage(t.src));
    const cols = 4;
    const gap = 10;
    const tw = (W - M * 2 - gap * (cols - 1)) / cols;
    const th = tw * (4 / 3);
    room(40 + th);
    await text(`Their board (${tiles.length})`, 14, { bold: true });
    at.y -= 16;
    for (let i = 0; i < tiles.length; i += cols) {
      room(th + 34);
      for (let c = 0; c < cols && i + c < tiles.length; c++) {
        const x = M + c * (tw + gap);
        const bytes = images[i + c];
        if (bytes) {
          try {
            const img = await pdf.embedJpg(bytes);
            // Fitted inside the tile on a soft backdrop, so nothing of the picture is cut off.
            const scale = Math.min(tw / img.width, th / img.height);
            const w = img.width * scale;
            const h = img.height * scale;
            at.page.drawRectangle({ x, y: at.y - th, width: tw, height: th, color: rgb(0.95, 0.94, 0.93) });
            at.page.drawImage(img, { x: x + (tw - w) / 2, y: at.y - th + (th - h) / 2, width: w, height: h });
          } catch {
            at.page.drawRectangle({ x, y: at.y - th, width: tw, height: th, color: rgb(0.95, 0.94, 0.93) });
          }
        }
        const saved = at.y;
        at.y = saved - th - 11;
        await text(wrap(tiles[i + c].label, fonts.bold, 8.5, tw)[0] ?? "", 8.5, { x, bold: true });
        at.y = saved - th - 21;
        await text(wrap(tiles[i + c].note, fonts.regular, 7.5, tw)[0] ?? "", 7.5, { x, color: MUTED });
        at.y = saved;
      }
      at.y -= th + 34;
    }
    at.y -= 24;
  }

  // ── Every answer ─────────────────────────────────────────────────────────
  for (const { section, items } of groups) {
    room(60);
    await text(section.en, 14, { bold: true });
    at.y -= 8;
    at.page.drawLine({ start: { x: M, y: at.y }, end: { x: W - M, y: at.y }, thickness: 0.7, color: LINE });
    at.y -= 16;
    for (const item of items) {
      const answer = item.text
        ? item.text
        : item.chosen.length
          ? item.chosen.map((c) => c.en).join(", ")
          : item.photos.length
            ? ""
            : "—";
      const extra = item.photos.length ? `${item.photos.length} picture${item.photos.length > 1 ? "s" : ""} uploaded (on the board)` : "";
      const rows = [...wrap(answer, fonts.bold, 10, W - M * 2 - 200), ...(extra ? [extra] : [])];
      room(rows.length * 14 + 8);
      const q = wrap(item.question.en, fonts.regular, 9.5, 185);
      await text(q[0] ?? "", 9.5, { color: MUTED });
      for (let r = 0; r < rows.length; r++) {
        await text(rows[r], 10, { x: M + 200, bold: !item.text && rows[r] !== extra, color: rows[r] === extra ? MUTED : INK });
        at.y -= 14;
      }
      at.y -= 4;
    }
    at.y -= 10;
  }

  // ── Design references: the second link, on pages of its own ─────────────
  const boardState = brief.board ? cleanBoard((brief.board as { state?: unknown }).state) : null;
  const boardRooms = boardState ? readBoard(boardState) : [];
  if (boardState && boardRooms.length) {
    at = newPage();
    await text("Design references", 18, { bold: true });
    at.y -= 18;
    const updated = brief.boardAt
      ? `  ·  updated ${brief.boardAt.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Amman" })}`
      : "";
    await text(`${lovedCount(boardState)} reference${lovedCount(boardState) === 1 ? "" : "s"} loved${updated}`, 10, { color: MUTED });
    at.y -= 14;
    at.page.drawLine({ start: { x: M, y: at.y }, end: { x: W - M, y: at.y }, thickness: 1, color: LINE });
    at.y -= 24;

    const cols = 3;
    const gap = 12;
    const tw = (W - M * 2 - gap * (cols - 1)) / cols;
    const th = tw * 0.75;
    const lineH = 11;
    for (const roomOut of boardRooms) {
      room(40 + (roomOut.loved.length ? th + 30 : 30));
      await text(roomOut.name, 13, { bold: true });
      at.y -= 16;
      const images = await inParallel(roomOut.loved, 6, (ref) => loadImage(ref.image));
      for (let i = 0; i < roomOut.loved.length; i += cols) {
        const row = roomOut.loved.slice(i, i + cols);
        const tallest = Math.max(...row.map((ref) => ref.colours.length));
        const rowH = th + 18 + tallest * lineH;
        room(rowH + 10);
        for (let c = 0; c < row.length; c++) {
          const ref = row[c];
          const x = M + c * (tw + gap);
          at.page.drawRectangle({ x, y: at.y - th, width: tw, height: th, color: rgb(0.95, 0.94, 0.93) });
          const bytes = images[i + c];
          if (bytes) {
            try {
              const img = await pdf.embedJpg(bytes);
              const scale = Math.min(tw / img.width, th / img.height);
              const w = img.width * scale;
              const h = img.height * scale;
              at.page.drawImage(img, { x: x + (tw - w) / 2, y: at.y - th + (th - h) / 2, width: w, height: h });
            } catch {
              // An unreadable picture leaves its tile blank rather than costing the document.
            }
          }
          const top = at.y;
          at.y = top - th - 12;
          await text(`No. ${String(ref.n).padStart(2, "0")}`, 9, { x, bold: true });
          for (let k = 0; k < ref.colours.length; k++) {
            const colour = ref.colours[k];
            at.y = top - th - 12 - (k + 1) * lineH;
            const hex = colour.hex.replace("#", "");
            at.page.drawRectangle({
              x,
              y: at.y - 1,
              width: 7,
              height: 7,
              color: rgb(parseInt(hex.slice(0, 2), 16) / 255, parseInt(hex.slice(2, 4), 16) / 255, parseInt(hex.slice(4, 6), 16) / 255),
              borderColor: LINE,
              borderWidth: 0.5,
            });
            const label = `${colour.piece}: ${colour.name ?? colour.hex.toUpperCase()}`;
            await text(wrap(label, fonts.regular, 7.5, tw - 11)[0] ?? "", 7.5, { x: x + 11, color: MUTED });
          }
          at.y = top;
        }
        at.y -= rowH + 10;
      }
      if (roomOut.note) {
        const rows = wrap(roomOut.note, fonts.regular, 10, W - M * 2 - 40);
        room(rows.length * 14 + 10);
        await text("Note", 9.5, { color: MUTED });
        for (const row of rows) {
          await text(row, 10, { x: M + 40 });
          at.y -= 14;
        }
      }
      at.y -= 16;
    }
  }

  // Page numbers along the foot.
  const pages = pdf.getPages();
  pages.forEach((page, i) => {
    page.drawText(`NEON · Style brief · ${i + 1}/${pages.length}`, { x: M, y: 22, size: 8, font: fonts.regular, color: MUTED });
  });

  const bytes = await pdf.save();
  const slug = brief.clientName.normalize("NFKD").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "client";
  return pdfDownload(bytes, `style-brief-${slug}.pdf`);
}
