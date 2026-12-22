"use client";

import Image from "next/image";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { ArrowLeft, ArrowRight, Check, ImagePlus, Loader2, Sparkles, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { KEEP_OPTION, SECTIONS, SPACE_LABELS, offersKeep, optionImage, type BriefOption, type BriefQuestion, type SpaceType } from "@/lib/brief-bank";
import { greetingName, isAnswered, MAX_PHOTOS, PHOTOS_KEY, photosOf, photoSrc, questionsFor, type BriefAnswers } from "@/lib/brief";
import { addBriefPhoto, removeBriefPhoto, saveBriefAnswers, submitBrief } from "@/lib/actions/brief-actions";
import { compressInBrowser } from "@/lib/client-image-compress";

// The client's side of the style brief (lib/brief.ts): one question a screen,
// pictures to tap, bubbles for words, saved as they go. Arabic first — the
// studio's clients are in Jordan — with English one tap away.

type Lang = "ar" | "en";

const UI = {
  hello: { ar: "أهلا {name}", en: "Hello {name}" },
  intro: {
    ar: "قبل ما نبلش التصميم، بدنا نتعرف على ذوقك. رح نوريك صور وخيارات، وانت اختار اللي بيشبهك. ما في جواب غلط — خليك مع أول إحساس.",
    en: "Before we start designing, we'd love to get to know your taste. We'll show you pictures and options — pick what feels like you. There are no wrong answers; go with your first reaction.",
  },
  minutes: { ar: "حوالي 5 دقايق · بينحفظ لحاله", en: "About 5 minutes · saves as you go" },
  start: { ar: "يلا نبلش", en: "Let's start" },
  resume: { ar: "كمّل من وين وقفت", en: "Continue where you left off" },
  next: { ar: "التالي", en: "Next" },
  skip: { ar: "تخطّي", en: "Skip" },
  back: { ar: "رجوع", en: "Back" },
  upTo: { ar: "اختار لحد {n}", en: "Pick up to {n}" },
  any: { ar: "اختار كل اللي بينطبق", en: "Pick all that apply" },
  full: { ar: "اخترت {n} — شيل وحدة لتختار غيرها", en: "That's {n} — remove one to pick another" },
  or: { ar: "أو", en: "or" },
  typeHere: { ar: "اكتب هون…", en: "Type here…" },
  doneTitle: { ar: "خلصنا! هاي اختياراتك", en: "All done! Here's what you picked" },
  doneHint: { ar: "إذا بدك تغيّر إشي ارجع. لما تكون جاهز ابعتها إلنا.", en: "Go back to change anything. When you're ready, send it to us." },
  send: { ar: "ابعت للاستوديو", en: "Send to the studio" },
  sending: { ar: "عم نبعت…", en: "Sending…" },
  thanks: { ar: "شكرًا {name}!", en: "Thank you, {name}!" },
  thanksHint: {
    ar: "وصلتنا اختياراتك. فريق NEON رح يدرسها ويتواصل معك قريب.",
    en: "We've got your picks. The NEON team will go through them and be in touch soon.",
  },
  edit: { ar: "عدّل إجاباتي", en: "Edit my answers" },
  nothing: { ar: "ما اخترت صور لسا", en: "No pictures picked yet" },
  saving: { ar: "بينحفظ…", en: "Saving…" },
  saved: { ar: "محفوظ", en: "Saved" },
  addPhoto: { ar: "ارفع صور", en: "Upload pictures" },
  uploading: { ar: "عم ترتفع…", en: "Uploading…" },
  photoLimit: { ar: "لحد {n} صور", en: "Up to {n} pictures" },
  photoFailed: { ar: "ما زبطت الصورة، جرّب وحدة ثانية", en: "That picture didn't go up. Try another one." },
  yourPhotos: { ar: "صورك", en: "Your pictures" },
} as const;

function say(lang: Lang, key: keyof typeof UI, vars?: Record<string, string | number>) {
  let text: string = UI[key][lang];
  for (const [name, value] of Object.entries(vars ?? {})) text = text.replaceAll(`{${name}}`, String(value));
  return text;
}

export function BriefFlow(props: {
  token: string;
  clientName: string;
  spaceType: SpaceType;
  initialAnswers: BriefAnswers;
  initialStep: number;
  submitted: boolean;
}) {
  const [lang, setLang] = useState<Lang>("ar");
  const [answers, setAnswers] = useState<BriefAnswers>(props.initialAnswers);
  // -1 is the welcome screen; questions.length is the review; "thanks" after sending.
  const [screen, setScreen] = useState<number | "thanks">(props.submitted ? "thanks" : -1);
  const [warn, setWarn] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">("idle");
  const [sending, startSending] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The newest answers, for a move made from a timer that closed over older ones.
  const latest = useRef<BriefAnswers>(props.initialAnswers);
  const firstName = greetingName(props.clientName);

  const questions = useMemo(() => questionsFor(props.spaceType, answers), [props.spaceType, answers]);
  const resumeAt = Math.min(props.initialStep, questions.length);

  useEffect(() => {
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
    document.documentElement.lang = lang;
  }, [lang]);

  function persist(next: BriefAnswers, step: number) {
    if (timer.current) clearTimeout(timer.current);
    setSaveState("saving");
    timer.current = setTimeout(async () => {
      await saveBriefAnswers(props.token, next, step).catch(() => null);
      setSaveState("saved");
    }, 700);
  }

  function go(to: number) {
    setWarn(null);
    setScreen(to);
    if (to >= 0) persist(latest.current, to);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function setAnswer(q: BriefQuestion, value: string[] | string, index: number) {
    const next = { ...latest.current, [q.id]: value };
    latest.current = next;
    setAnswers(next);
    persist(next, index);
  }

  function toggle(q: BriefQuestion, option: BriefOption, index: number) {
    const most = q.max ?? 1;
    const current = latest.current[q.id];
    const held = (Array.isArray(current) ? current : []).filter((id) => id !== KEEP_OPTION.id);
    // "Same as what I have" (guest room) stands alone and moves on.
    if (option.id === KEEP_OPTION.id) {
      const wasKept = Array.isArray(current) && current.includes(KEEP_OPTION.id);
      setWarn(null);
      setAnswer(q, wasKept ? [] : [KEEP_OPTION.id], index);
      if (!wasKept) setTimeout(() => go(index + 1), 380);
      return;
    }
    if (most === 1) {
      const chosen = held[0] === option.id ? [] : [option.id];
      setAnswer(q, chosen, index);
      // A single choice moves on by itself, a beat after the tap shows.
      if (chosen.length) setTimeout(() => go(index + 1), 380);
      return;
    }
    if (held.includes(option.id)) {
      setWarn(null);
      setAnswer(q, held.filter((id) => id !== option.id), index);
    } else if (held.length >= most) {
      setWarn(say(lang, "full", { n: most }));
    } else {
      setAnswer(q, [...held, option.id], index);
    }
  }

  function send() {
    startSending(async () => {
      const result = await submitBrief(props.token, latest.current).catch(() => ({ ok: false }));
      if (result.ok) setScreen("thanks");
    });
  }

  const shell = (children: React.ReactNode, footer?: React.ReactNode) => (
    <main className="client-page min-h-dvh bg-background text-ink" style={{ fontFamily: lang === "ar" ? "var(--font-arabic), var(--font-sans)" : undefined }}>
      <header className="sticky top-0 z-30 border-b border-ink/5 bg-background/90 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
          <span className="font-display text-lg font-semibold tracking-wide" dir="ltr">NEON</span>
          <div className="flex items-center gap-3">
            {saveState !== "idle" && typeof screen === "number" && screen >= 0 && (
              <span className="text-xs text-ink/45">{say(lang, saveState === "saving" ? "saving" : "saved")}</span>
            )}
            <button
              onClick={() => setLang(lang === "ar" ? "en" : "ar")}
              className="rounded-full border border-ink/10 bg-white/70 px-3 py-1 text-xs font-semibold"
            >
              {lang === "ar" ? "English" : "عربي"}
            </button>
          </div>
        </div>
        {typeof screen === "number" && screen >= 0 && screen < questions.length && (
          <div className="h-1 bg-ink/5">
            <div className="h-1 bg-clay transition-all duration-500" style={{ width: `${((screen + 1) / questions.length) * 100}%` }} />
          </div>
        )}
      </header>
      <div className="mx-auto max-w-5xl px-4 pb-32 pt-6">{children}</div>
      {footer && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-ink/5 bg-background/95 backdrop-blur">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">{footer}</div>
        </div>
      )}
    </main>
  );

  // ── Thanks ────────────────────────────────────────────────────────────────
  if (screen === "thanks") {
    return shell(
      <div className="flex min-h-[70dvh] flex-col items-center justify-center text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-full bg-clay text-white">
          <Check size={30} />
        </div>
        <h1 className="mt-6 text-3xl font-semibold">{say(lang, "thanks", { name: firstName })}</h1>
        <p className="mt-3 max-w-md text-ink/60">{say(lang, "thanksHint")}</p>
        <button onClick={() => go(questions.length)} className="mt-8 rounded-full border border-ink/15 px-5 py-2.5 text-sm font-medium">
          {say(lang, "edit")}
        </button>
      </div>
    );
  }

  // ── Welcome ───────────────────────────────────────────────────────────────
  if (screen === -1) {
    const preview = questions.find((q) => q.kind === "pick");
    return shell(
      <div className="flex flex-col items-center pt-4 text-center">
        {preview && (
          <div className="grid w-full max-w-md grid-cols-3 gap-2">
            {preview.options.slice(0, 6).map((o, i) => (
              <Thumb key={o.id} src={optionImage(preview, o)} label="" className={cn("aspect-[3/4] rounded-2xl", i % 2 ? "mt-6" : "")} />
            ))}
          </div>
        )}
        <span className="mt-8 rounded-full bg-clay/10 px-3 py-1 text-xs font-semibold text-clay-deep">
          {SPACE_LABELS[props.spaceType][lang]}
        </span>
        <h1 className="mt-4 text-3xl font-semibold sm:text-4xl">{say(lang, "hello", { name: firstName })}</h1>
        <p className="mt-4 max-w-lg leading-relaxed text-ink/65">{say(lang, "intro")}</p>
        <p className="mt-3 text-sm text-ink/45">{say(lang, "minutes")}</p>
        <button
          onClick={() => go(resumeAt > 0 ? resumeAt : 0)}
          className="mt-8 flex items-center gap-2 rounded-full bg-ink px-8 py-3.5 font-semibold text-white shadow-lg"
        >
          <Sparkles size={18} />
          {resumeAt > 0 ? say(lang, "resume") : say(lang, "start")}
        </button>
      </div>
    );
  }

  // ── Review ────────────────────────────────────────────────────────────────
  if (screen >= questions.length) {
    const picked = questions.flatMap((q) => {
      const value = answers[q.id];
      if (!Array.isArray(value)) return [];
      return q.options.filter((o) => value.includes(o.id) && o.q).map((o) => ({ key: `${q.id}-${o.id}`, src: optionImage(q, o), label: o[lang] }));
    }).concat(photosOf(answers).map((url) => ({ key: url, src: photoSrc(url), label: say(lang, "yourPhotos") })));
    return shell(
      <div>
        <h1 className="text-center text-3xl font-semibold">{say(lang, "doneTitle")}</h1>
        <p className="mx-auto mt-2 max-w-md text-center text-ink/60">{say(lang, "doneHint")}</p>
        {picked.length === 0 ? (
          <p className="mt-10 text-center text-ink/45">{say(lang, "nothing")}</p>
        ) : (
          <div className="mt-8 columns-2 gap-3 sm:columns-3 lg:columns-4">
            {picked.map((p, i) => (
              <Thumb key={p.key} src={p.src} label={p.label} className={cn("mb-3 break-inside-avoid rounded-2xl", i % 3 === 1 ? "aspect-[3/5]" : "aspect-[3/4]")} />
            ))}
          </div>
        )}
      </div>,
      <>
        <button onClick={() => go(questions.length - 1)} className="flex items-center gap-1.5 rounded-full px-4 py-2.5 text-sm font-medium text-ink/70">
          {lang === "ar" ? <ArrowRight size={16} /> : <ArrowLeft size={16} />}
          {say(lang, "back")}
        </button>
        <button onClick={send} disabled={sending} className="rounded-full bg-clay px-7 py-3 font-semibold text-white shadow-lg disabled:opacity-60">
          {sending ? say(lang, "sending") : say(lang, "send")}
        </button>
      </>
    );
  }

  // ── A question ────────────────────────────────────────────────────────────
  const index = screen;
  const q = questions[index];
  const section = SECTIONS.find((s) => s.id === q.section)!;
  const held = Array.isArray(answers[q.id]) ? (answers[q.id] as string[]) : [];
  const most = q.max ?? 1;
  const hint = (lang === "ar" ? q.hintAr : q.hintEn) ?? (most >= q.options.length ? say(lang, "any") : most > 1 ? say(lang, "upTo", { n: most }) : null);
  const answered = isAnswered(q, answers);

  return shell(
    <div>
      <p className="text-center text-xs font-semibold uppercase tracking-[0.2em] text-clay">
        {section[lang]} · {index + 1}/{questions.length}
      </p>
      <h1 className="mt-3 text-center text-2xl font-semibold sm:text-3xl">{q[lang]}</h1>
      {hint && <p className="mt-2 text-center text-sm text-ink/55">{hint}</p>}
      {warn && <p className="mt-2 text-center text-sm font-medium text-clay-deep">{warn}</p>}

      <div className="mt-6">
        {q.kind === "pick" && (
          <div className={cn("grid gap-3", q.options.length <= 4 ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4")}>
            {q.options.map((o) => (
              <PictureCard key={o.id} src={optionImage(q, o)} label={o[lang]} chosen={held.includes(o.id)} order={held.indexOf(o.id)} onClick={() => toggle(q, o, index)} />
            ))}
          </div>
        )}

        {q.kind === "pair" && (
          <div className="relative grid grid-cols-2 gap-3">
            {q.options.map((o) => (
              <PictureCard key={o.id} tall src={optionImage(q, o)} label={o[lang]} chosen={held.includes(o.id)} order={-1} onClick={() => toggle(q, o, index)} />
            ))}
            <span className="pointer-events-none absolute left-1/2 top-1/2 flex h-12 w-12 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white text-sm font-semibold shadow-lg">
              {say(lang, "or")}
            </span>
          </div>
        )}

        {q.kind === "swatch" && (
          <div className="flex flex-wrap justify-center gap-5">
            {q.options.map((o) => {
              const chosen = held.includes(o.id);
              const colours = o.swatch ?? [];
              const stops = colours.map((c, i) => `${c} ${(i / colours.length) * 360}deg ${((i + 1) / colours.length) * 360}deg`).join(", ");
              return (
                <button key={o.id} onClick={() => toggle(q, o, index)} className="flex w-24 flex-col items-center gap-2 sm:w-28">
                  <span
                    className={cn(
                      "relative h-24 w-24 rounded-full shadow-md transition-transform sm:h-28 sm:w-28",
                      chosen ? "scale-105 ring-4 ring-clay ring-offset-4 ring-offset-background" : "hover:scale-105"
                    )}
                    style={{ background: `conic-gradient(${stops})` }}
                  >
                    {chosen && (
                      <span className="absolute -end-1 -top-1 flex h-7 w-7 items-center justify-center rounded-full bg-clay text-white">
                        <Check size={15} />
                      </span>
                    )}
                  </span>
                  <span className={cn("text-center text-sm", chosen ? "font-semibold" : "text-ink/70")}>{o[lang]}</span>
                </button>
              );
            })}
          </div>
        )}

        {q.kind === "chips" && (
          <div className="mx-auto flex max-w-2xl flex-wrap justify-center gap-3">
            {q.options.map((o) => {
              const chosen = held.includes(o.id);
              return (
                <button
                  key={o.id}
                  onClick={() => toggle(q, o, index)}
                  className={cn(
                    "rounded-full border px-5 py-3 text-base font-medium shadow-sm transition-all",
                    chosen ? "scale-105 border-clay bg-clay text-white shadow-md" : "border-ink/10 bg-white/80 hover:border-clay/40"
                  )}
                >
                  {chosen && <Check size={15} className="me-1.5 inline -translate-y-px" />}
                  {o[lang]}
                </button>
              );
            })}
          </div>
        )}

        {offersKeep(q, props.spaceType) && (
          <div className="mt-5 flex justify-center">
            <button
              onClick={() => toggle(q, KEEP_OPTION, index)}
              className={cn(
                "rounded-full border px-5 py-3 text-base font-medium shadow-sm transition-all",
                held.includes(KEEP_OPTION.id) ? "scale-105 border-clay bg-clay text-white shadow-md" : "border-ink/10 bg-white/80 hover:border-clay/40"
              )}
            >
              {held.includes(KEEP_OPTION.id) && <Check size={15} className="me-1.5 inline -translate-y-px" />}
              {KEEP_OPTION[lang]}
            </button>
          </div>
        )}

        {q.kind === "text" && (
          <textarea
            value={typeof answers[q.id] === "string" ? (answers[q.id] as string) : ""}
            onChange={(e) => setAnswer(q, e.target.value, index)}
            rows={5}
            maxLength={2000}
            placeholder={say(lang, "typeHere")}
            className="mx-auto block w-full max-w-2xl rounded-2xl border border-ink/10 bg-white/80 p-4 text-base outline-none focus:border-clay"
          />
        )}

        {q.photos && (
          <PhotoAdder
            token={props.token}
            lang={lang}
            photos={photosOf(answers)}
            onChange={(photos) => {
              const next = { ...latest.current, [PHOTOS_KEY]: photos };
              latest.current = next;
              setAnswers(next);
            }}
          />
        )}
      </div>
    </div>,
    <>
      <button onClick={() => go(index - 1)} className="flex items-center gap-1.5 rounded-full px-4 py-2.5 text-sm font-medium text-ink/70">
        {lang === "ar" ? <ArrowRight size={16} /> : <ArrowLeft size={16} />}
        {say(lang, "back")}
      </button>
      <button
        onClick={() => go(index + 1)}
        className={cn("flex items-center gap-1.5 rounded-full px-7 py-3 font-semibold shadow-md", answered ? "bg-ink text-white" : "border border-ink/15 bg-white text-ink/70")}
      >
        {answered ? say(lang, "next") : say(lang, "skip")}
        {lang === "ar" ? <ArrowLeft size={16} /> : <ArrowRight size={16} />}
      </button>
    </>
  );
}

function PictureCard(props: { src: string | null; label: string; chosen: boolean; order: number; tall?: boolean; onClick: () => void }) {
  return (
    <button
      onClick={props.onClick}
      className={cn(
        "group relative overflow-hidden rounded-2xl bg-ink/5 text-start shadow-sm transition-all duration-200",
        props.tall ? "aspect-[3/5]" : "aspect-[3/4]",
        props.chosen ? "scale-[0.97] ring-4 ring-clay" : "hover:shadow-lg"
      )}
    >
      <Thumb src={props.src} label={props.label} className="absolute inset-0" plain />
      <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent px-3 pb-3 pt-10 text-sm font-semibold text-white sm:text-base">
        {props.label}
      </span>
      {props.chosen && (
        <span className="absolute end-2 top-2 flex h-8 w-8 items-center justify-center rounded-full bg-clay text-sm font-bold text-white shadow-lg">
          {props.order >= 0 ? props.order + 1 : <Check size={16} />}
        </span>
      )}
    </button>
  );
}

function Thumb(props: { src: string | null; label: string; className?: string; plain?: boolean }) {
  const [broken, setBroken] = useState(false);
  return (
    <span className={cn("relative block overflow-hidden bg-gradient-to-br from-clay/15 to-ink/10", props.className)}>
      {props.src && !broken && (
        <Image src={props.src} alt={props.label} fill unoptimized sizes="(max-width: 640px) 50vw, 25vw" className="object-cover transition-transform duration-500 group-hover:scale-105" onError={() => setBroken(true)} />
      )}
      {!props.plain && props.label && (
        <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/60 to-transparent px-2.5 pb-2 pt-8 text-xs font-semibold text-white">{props.label}</span>
      )}
    </span>
  );
}

/**
 * The client's own pictures, on the Pinterest question: shrunk in the browser,
 * sent one at a time, shown as they land, and each one removable.
 */
function PhotoAdder(props: { token: string; lang: Lang; photos: string[]; onChange: (photos: string[]) => void }) {
  const { lang, photos } = props;
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const room = MAX_PHOTOS - photos.length;

  async function add(files: FileList | null) {
    if (!files?.length) return;
    setError(null);
    setBusy(true);
    try {
      for (const file of Array.from(files).slice(0, room)) {
        const form = new FormData();
        form.append("photo", await compressInBrowser(file));
        const result = await addBriefPhoto(props.token, form).catch(() => ({ ok: false, photos: undefined }));
        if (result.ok && result.photos) props.onChange(result.photos);
        else setError(say(lang, "photoFailed"));
      }
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  async function remove(url: string) {
    const result = await removeBriefPhoto(props.token, url).catch(() => null);
    if (result?.ok && result.photos) props.onChange(result.photos);
  }

  return (
    <div className="mx-auto mt-4 flex w-full max-w-2xl flex-col gap-3">
      {photos.length > 0 && (
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
          {photos.map((url) => (
            <div key={url} className="relative aspect-[3/4] overflow-hidden rounded-xl bg-ink/5">
              <Image src={photoSrc(url, 320)} alt="" fill unoptimized className="object-cover" />
              <button
                type="button"
                onClick={() => remove(url)}
                aria-label="Remove"
                className="absolute end-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-full bg-black/60 text-white"
              >
                <X size={14} />
              </button>
            </div>
          ))}
        </div>
      )}
      <input ref={input} type="file" accept="image/*" multiple className="hidden" onChange={(e) => add(e.target.files)} />
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={busy || room <= 0}
          onClick={() => input.current?.click()}
          className="inline-flex items-center gap-2 rounded-full border border-ink/15 bg-white/80 px-5 py-2.5 text-sm font-semibold text-ink shadow-sm disabled:opacity-50"
        >
          {busy ? <Loader2 size={16} className="animate-spin" /> : <ImagePlus size={16} />}
          {busy ? say(lang, "uploading") : say(lang, "addPhoto")}
        </button>
        <span className="text-xs text-ink/45">{say(lang, "photoLimit", { n: MAX_PHOTOS })}</span>
        {error && <span className="text-sm text-clay-deep">{error}</span>}
      </div>
    </div>
  );
}
