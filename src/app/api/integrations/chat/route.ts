import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { channelFor } from "@/lib/chat";
import type { ChatViewer, Conversation } from "@/lib/chat-conversations";
import { postChatMessage } from "@/lib/chat-send";
import { Refusal } from "@/lib/refusal";
import { saveFile } from "@/lib/storage";

// A program outside the portal posting a picture into the chat — asked for on
// 2026-12-10 so a button on the owner's computer can send a screenshot straight
// to an employee's chat (Salem's first) without opening the portal.
//
// It writes as the manager, into the manager's private conversation with that
// employee (or the team group), through postChatMessage, so the message, the
// read mark and the employee's notification are exactly the ones the chat box
// makes.
//
// GET  → the team: { team: [{ id, name }] }, to find who `to` should be.
// POST multipart/form-data:
//        to      employee id, or the name as the portal shows it (any case),
//                or "team" for the team group
//        photo   the image (field "image" is taken too)
//        caption optional text under it (field "body" is taken too)
//      → { ok: true, messageId, to: { id, name } }
//
// Authorization: Bearer <CHAT_API_KEY>. Shut (404) unless CHAT_API_KEY is set,
// like the desk routes without DESK_SECRET.

export const dynamic = "force-dynamic";

const MAX_CAPTION = 4000;
const MANAGER: ChatViewer = { type: "ADMIN", id: null, name: "Manager" };

function authorised(request: Request) {
  const secret = process.env.CHAT_API_KEY;
  if (!secret) return false;
  const header = request.headers.get("authorization") ?? "";
  const given = Buffer.from(header.startsWith("Bearer ") ? header.slice(7).trim() : "");
  const wanted = Buffer.from(secret);
  return given.length === wanted.length && timingSafeEqual(given, wanted);
}

function team() {
  return prisma.employee.findMany({
    where: { active: true, accessRole: "EMPLOYEE" },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
}

/** Who `to` names: the team group, or one active employee by id or by name. */
async function recipient(to: string): Promise<{ conversation: Conversation; id: string; name: string } | null> {
  const wanted = to.trim();
  if (!wanted) return null;
  if (wanted.toLowerCase() === "team") return { conversation: { kind: "team" }, id: "team", name: "NEON Team" };
  const people = await team();
  const person =
    people.find((p) => p.id === wanted) ?? people.find((p) => p.name.trim().toLowerCase() === wanted.toLowerCase());
  return person ? { conversation: { kind: "direct", employeeId: person.id }, id: person.id, name: person.name } : null;
}

export async function GET(request: Request) {
  if (!authorised(request)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ team: await team() });
}

export async function POST(request: Request) {
  if (!authorised(request)) return NextResponse.json({ error: "Not found" }, { status: 404 });

  if (!(request.headers.get("content-type") ?? "").includes("multipart/form-data")) {
    return NextResponse.json({ error: "Send multipart/form-data with to and photo." }, { status: 400 });
  }
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "That upload could not be read." }, { status: 400 });
  }

  const target = await recipient(String(form.get("to") ?? ""));
  if (!target) return NextResponse.json({ error: "Nobody on the team by that name or id. GET this URL for the list." }, { status: 404 });

  const file = form.get("photo") ?? form.get("image");
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json({ error: "Attach the picture as photo." }, { status: 400 });
  }
  const caption = String(form.get("caption") ?? form.get("body") ?? "").trim().slice(0, MAX_CAPTION) || null;

  const channel = await channelFor(MANAGER, target.conversation);
  if (!channel) return NextResponse.json({ error: "That conversation could not be opened." }, { status: 404 });

  try {
    const saved = await saveFile(file, "chat/photos", "image");
    const message = await postChatMessage(MANAGER, target.conversation, channel.id, {
      kind: "IMAGE",
      body: caption,
      attachmentUrl: saved.url,
      attachmentName: file.name || "Photo",
      attachmentType: saved.fileType,
      attachmentSize: saved.fileSize,
    });
    return NextResponse.json({ ok: true, messageId: message.id, to: { id: target.id, name: target.name } });
  } catch (error) {
    if (error instanceof Refusal) return NextResponse.json({ error: error.message }, { status: 400 });
    throw error;
  }
}
