import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

// A guard that goes missing is invisible to everything else we run.
//
// It typechecks. It lints. It builds. Every other test passes. The only thing
// that notices is somebody calling the action, and by then it has happened. So
// the check that used to be a paragraph in the README is a test instead.
//
// There are several guards now, and which one an action carries is the whole
// point:
//
//   - `requireAdmin` is the manager alone: payroll, employees, settings,
//     automation, warnings — and creating or deleting a project.
//   - `requireStaff` is the manager **or** anybody on the team, for the
//     contents of a project. The studio decided the team works a project the
//     way the manager does, including removing a file and not only adding one.
//   - `requireTaskAssigner` is the manager **or one ticked person at a time**,
//     for handing work out — the week board, and nothing else. The studio
//     moved it here deliberately; it is not `requireStaff`, because what
//     somebody else spends their day on is not the same kind of thing as the
//     contents of a project.
//
// The dangerous direction is one-way: an action that quietly moves from the
// first to the second hands the whole team something meant for the manager.
// Counting is what catches it, because nothing else can.
//
// Deliberately narrow: the files below are the ones whose exports have actually
// been read and accounted for, one by one. A sweep of every action file would
// need an opinion about employee-side and login actions too, and a test that
// guesses is worse than one that is honest about its scope.

const DIR = join(process.cwd(), "src", "lib", "actions");

const ADMIN = "await requireAdmin();";
const STAFF = "await requireStaff();";
const ASSIGNER = "await requireTaskAssigner();";
const VISITOR = "await requireSiteVisitor();";

/** How many of each file's exports carry each check. */
const EXPECTED: Record<string, { admin: number; staff: number }> = {
  // A project's own contents: the team works these.
  "gallery-actions.ts": { admin: 0, staff: 4 },
  "drawing-actions.ts": { admin: 0, staff: 4 },
  "document-actions.ts": { admin: 0, staff: 2 },
  // Two for the items and two for the BOQ as a file (lib/boq-files.ts).
  "boq-actions.ts": { admin: 0, staff: 4 },
  // Two for the line items and two for the price as a file (lib/pricing-files.ts).
  "pricing-actions.ts": { admin: 0, staff: 4 },
  "material-actions.ts": { admin: 0, staff: 2 },
  "furniture-actions.ts": { admin: 0, staff: 2 },
  "hotspot-actions.ts": { admin: 0, staff: 2 },
  // Two halves each: the studio's actions are guarded, the client's is not.
  "approval-actions.ts": { admin: 0, staff: 2 },
  "comment-actions.ts": { admin: 0, staff: 2 },
  // Mixed on purpose — see NAMED below, which is the part that matters.
  "project-actions.ts": { admin: 1, staff: 7 },
  "whatsapp-actions.ts": { admin: 6, staff: 1 },
  // A project on the portfolio or off it, and its order (2026-12-17), are the team's; the number is the manager's.
  "portfolio-actions.ts": { admin: 1, staff: 3 },
  // The manager's alone.
  "analytics-actions.ts": { admin: 1, staff: 0 },
  "admin-alert-actions.ts": { admin: 1, staff: 0 },
  "push-test-actions.ts": { admin: 1, staff: 0 },
  // The client style brief: the team makes and links them, deleting one is the
  // manager's, and the client answers through the link.
  "brief-actions.ts": { admin: 1, staff: 2 },
};

/**
 * The exports where the *particular* guard is the decision, not the count.
 *
 * A count keeps the totals honest; these keep the right ones on the right side
 * of the line. Every one of them would be a quiet disaster the other way.
 */
const NAMED: Record<string, { file: string; guard: string; why: string }> = {
  deleteProject: {
    file: "project-actions.ts",
    guard: ADMIN,
    why: "it takes the project and every file it holds out of storage for good",
  },
  createProject: {
    file: "project-actions.ts",
    guard: STAFF,
    why: "the studio asked for it: the team start their own projects, as they already work every tab of one",
  },
  regenerateProjectCode: {
    file: "project-actions.ts",
    guard: STAFF,
    why: "it is regenerating the link in the other shape the credential comes in, and that is the team's too",
  },
  setPublishState: {
    file: "project-actions.ts",
    guard: STAFF,
    why: "publishing is on the project screen the team was given",
  },
  regenerateProjectLink: {
    file: "project-actions.ts",
    guard: STAFF,
    why: "it is on the project screen the team was given",
  },
  sendProjectWhatsApp: {
    file: "whatsapp-actions.ts",
    guard: STAFF,
    why: "Send to Client is on the project screen the team was given",
  },
  savePortfolio: {
    file: "portfolio-actions.ts",
    guard: STAFF,
    why: "the studio asked for the team to put projects on the portfolio and take them off",
  },
  hideFromPortfolio: {
    file: "portfolio-actions.ts",
    guard: STAFF,
    why: "taking a project off the portfolio is the team's too",
  },
  movePortfolio: {
    file: "portfolio-actions.ts",
    guard: STAFF,
    why: "the team orders the portfolio too (2026-12-17)",
  },
  savePortfolioContact: {
    file: "portfolio-actions.ts",
    guard: ADMIN,
    why: "the number every visitor is told to message is the studio's",
  },
  unlinkWhatsApp: {
    file: "whatsapp-actions.ts",
    guard: ADMIN,
    why: "it would take the whole platform's messaging down with it",
  },
  saveTimezone: {
    file: "whatsapp-actions.ts",
    guard: ADMIN,
    why: "it moves every day, deadline and payslip in the platform",
  },
  sendTestWhatsApp: {
    file: "whatsapp-actions.ts",
    guard: ADMIN,
    why: "free text to any number at all, which is not a project action",
  },
};

/**
 * Files where `requireStaff` belongs. Anything else reaching for it is the
 * regression this whole test exists for: the manager's own tools handed to the
 * team by somebody who grabbed the nearer guard.
 */
const MAY_USE_STAFF = new Set(Object.keys(EXPECTED));

/**
 * Actions that are open on purpose, with the reason.
 *
 * A client has no login: the project link is the credential. Each of these is
 * scoped by token inside its own `where`, so a guessed id without the matching
 * link finds nothing. Adding a name here should take an argument, not a shrug.
 */
const DELIBERATELY_OPEN: Record<string, string> = {
  respondToApproval: "the client responds through their project link, not a session",
  createComment: "the client comments through their project link, not a session",
  saveBriefAnswers: "the client answers their style brief through its link, not a session",
  submitBrief: "the client finishes their style brief through its link, not a session",
  addBriefPhoto: "the client adds their own pictures to the style brief through its link, not a session",
  removeBriefPhoto: "the client removes one of their own pictures through the brief's link, not a session",
  saveLeadCheckAnswer: "whoever the manager sent a lead-check link answers through that link, not a session",
};

/** Which file each deliberately open action lives in. */
const OPEN_FILE: Record<string, string> = {
  respondToApproval: "approval-actions.ts",
  createComment: "comment-actions.ts",
  saveBriefAnswers: "brief-actions.ts",
  submitBrief: "brief-actions.ts",
  addBriefPhoto: "brief-actions.ts",
  removeBriefPhoto: "brief-actions.ts",
  saveLeadCheckAnswer: "lead-check-actions.ts",
};

function read(file: string): string {
  return readFileSync(join(DIR, file), "utf8");
}

/**
 * The file with its comments taken out.
 *
 * Because a sweep for a guard's *name* cannot tell a call from an explanation
 * of why that guard is deliberately not used — and the moment an action file
 * says "this is not requireStaff, because…", the check fails something that is
 * right. The same trap this file already documents for the "use server"
 * directive, met a second time from the other direction.
 */
function code(file: string): string {
  return read(file)
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");
}

/** Each exported action, as its name and its body. */
function exportedActions(source: string): { name: string; body: string }[] {
  return source
    .split(/\nexport async function /)
    .slice(1)
    .map((chunk) => ({ name: chunk.slice(0, chunk.search(/[\s(]/)), body: chunk }));
}

describe("every action checks the session itself", () => {
  for (const [file, expected] of Object.entries(EXPECTED)) {
    it(`${file} guards ${expected.admin} as the manager and ${expected.staff} as the studio`, () => {
      const actions = exportedActions(read(file));

      const admin = actions.filter((action) => action.body.includes(ADMIN));
      const staff = actions.filter((action) => action.body.includes(STAFF));

      assert.equal(admin.length, expected.admin, `${file}: manager-only exports`);
      assert.equal(staff.length, expected.staff, `${file}: studio-wide exports`);

      // Anything left open must be open on purpose and say why.
      for (const action of actions) {
        if (action.body.includes(ADMIN) || action.body.includes(STAFF)) continue;
        assert.ok(
          DELIBERATELY_OPEN[action.name],
          `${file}: ${action.name} has no session check and is not in the deliberately-open list`
        );
      }
    });
  }

  it("keeps the particular exports on the side of the line they were put on", () => {
    for (const [name, { file, guard, why }] of Object.entries(NAMED)) {
      const action = exportedActions(read(file)).find((candidate) => candidate.name === name);

      assert.ok(action, `${name} has gone from ${file}`);
      assert.ok(action.body.includes(guard), `${name} must carry ${guard.trim()} — ${why}`);
    }
  });

  it("keeps the client's own actions open, because a client has no session", () => {
    // The opposite failure: somebody "fixes" these and the client page dies
    // with Unauthorized on every comment and every approval.
    for (const [name, reason] of Object.entries(DELIBERATELY_OPEN)) {
      const file = OPEN_FILE[name];
      const action = exportedActions(read(file)).find((candidate) => candidate.name === name);

      assert.ok(action, `${name} has gone from ${file}`);
      assert.ok(!action.body.includes(ADMIN) && !action.body.includes(STAFF), `${name} must stay open: ${reason}`);
      // Open, but not unprotected: the token is what scopes it.
      assert.ok(action.body.includes("token"), `${name} must still be scoped by its link's token`);
    }
  });

  it("keeps the guards themselves out of a 'use server' module", () => {
    // Every export of a "use server" file is a public endpoint. A guard that can
    // be called over the network is not a guard.
    //
    // The check is for the directive on a line of its own, not for the words.
    // The guard file explains in prose why it is not a "use server" module, and
    // a substring search reads that explanation as the very thing it warns
    // against — which is how a check ends up failing something that is right.
    const guard = readFileSync(join(process.cwd(), "src", "lib", "admin-guard.ts"), "utf8");
    const directives = guard
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line === '"use server";' || line === "'use server';");

    assert.deepEqual(directives, [], "admin-guard.ts must not be a 'use server' module");
    assert.ok(guard.includes("export async function requireAdmin"));
    assert.ok(guard.includes("export async function requireStaff"));
    assert.ok(guard.includes("export async function requireTaskAssigner"));
    assert.ok(guard.includes("export async function requireWhatsAppAccess"));
    assert.ok(guard.includes("export async function requireSiteVisitor"));
  });
});

describe("one definition of each check, not twenty-five", () => {
  const files = readdirSync(DIR).filter((name) => name.endsWith("-actions.ts"));

  it("has no action file writing its own", () => {
    // Every one of these used to carry an identical five-line copy. They were
    // all correct — that is the point. A security primitive does not drift
    // because somebody is careless; it drifts because there are twenty-five
    // chances for one of them to be edited and the rest not.
    const local = files.filter((file) => /^async function require(Admin|Staff)/m.test(read(file)));

    assert.deepEqual(local, [], `these define their own guard instead of importing lib/admin-guard.ts: ${local.join(", ")}`);
  });

  it("keeps the raw session primitives to the two files that issue sessions", () => {
    // Reading the cookie directly anywhere else is a guard being written a
    // second time, whatever it is called.
    //
    // There are three now. admin-lock-actions.ts re-issues the manager's
    // session rather than reading it to decide anything: the hour of editing
    // lives inside the signed token (lib/auth.ts), so saying the password
    // again, locking early, and changing the password all mean writing a new
    // one. It asks  who this is, like everything else.
    const touching = files.filter((file) => read(file).includes("SESSION_COOKIE_NAME")).sort();

    assert.deepEqual(touching, ["admin-lock-actions.ts", "auth-actions.ts", "employee-auth-actions.ts"]);
  });

  it("lets the studio-wide guard nowhere near the manager's own tools", () => {
    // The one regression this change made possible, and the one nothing else
    // would catch: payroll, employees, settings, automation and warnings are
    // the manager's. An action there reaching for the nearer guard hands the
    // whole team something that was never theirs, and it would typecheck,
    // lint, build and pass every other test on the way through.
    //
    // The week board used to be on that list and is not any more — it is
    // `requireTaskAssigner` now, which is one ticked person rather than the
    // team. That is a narrowing of this rule, not a hole in it: the sweep
    // below still refuses `requireStaff` everywhere outside MAY_USE_STAFF, and
    // the assigner's own files are pinned by their own test.
    const reaching = files.filter((file) => !MAY_USE_STAFF.has(file) && code(file).includes("requireStaff")).sort();

    assert.deepEqual(reaching, [], `these are the manager's alone and must not use requireStaff: ${reaching.join(", ")}`);
  });

  it("keeps handing work out on the assigner's guard, not the manager's and not the team's", () => {
    // The studio widened who may give the team work, and the shape of that
    // matters more than the fact of it: every export of the week board carries
    // the assigner's guard — one left behind on `requireAdmin` is a screen
    // that half works for the person who was given it — and nothing else does.
    const week = exportedActions(read("assigned-task-actions.ts"));
    assert.ok(week.length > 0, "assigned-task-actions.ts has no exports — has it moved?");
    for (const action of week) {
      assert.ok(action.body.includes(ASSIGNER), `${action.name} must carry ${ASSIGNER.trim()}`);
    }

    // And the project board is untouched: it is not on the screen the
    // assigner was given, and most of that file *defines* the process — a step
    // added there appears on every project the studio runs. A guard spreading
    // into it would be handing over the shape of the studio's delivery.
    const board = exportedActions(read("task-actions.ts"));
    const loosened = board.filter((action) => !action.body.includes(ADMIN)).map((action) => action.name);
    assert.deepEqual(loosened, [], `task-actions.ts is the manager's: ${loosened.join(", ")}`);
  });

  it("keeps the site-visit diary behind its own guard, and its approval behind the manager's", () => {
    // Every export writes to the studio's record of where it has been, and
    // each one re-reads the row it is about to change — an id in a form is
    // not evidence of whose visit it is.
    //
    // The split is the interesting part. Writing the diary is the visitor's:
    // scheduling, changing, saying what happened. **Agreeing that a visit is
    // finished is not** — it is the manager's, on the client's own answer, the
    // same way finished work is approved rather than announced. An approval
    // that drifted onto the visitor's guard would let somebody sign off their
    // own visit, which is the one thing this shape exists to prevent.
    // `assignSiteVisit` is here because it hands a visit to *somebody else* —
    // the manager saying a client needs seeing. Scheduling one's own is the
    // visitor's, and the two live in the same file.
    const MANAGERS = new Set(["assignSiteVisit", "approveSiteVisit", "reopenSiteVisit"]);

    const actions = exportedActions(read("site-visit-actions.ts"));
    assert.ok(actions.length > 0, "site-visit-actions.ts has no exports — has it moved?");

    for (const action of actions) {
      const wanted = MANAGERS.has(action.name) ? ADMIN : VISITOR;
      assert.ok(action.body.includes(wanted), `${action.name} must carry ${wanted.trim()}`);
    }

    // And both of the manager's are still there to be checked.
    for (const name of MANAGERS) {
      assert.ok(actions.some((action) => action.name === name), `${name} has gone`);
    }
  });

  it("holds the employee's own project actions to the same standard", () => {
    // A different guard, but the identical failure: an exported action with no
    // session check at all typechecks, lints, builds, and passes every other
    // test. These put drawings and photos straight onto a client's page, so an
    // unguarded one would be reachable by anybody who knew the endpoint.
    const unguarded = exportedActions(read("employee-project-actions.ts"))
      .filter((action) => !action.body.includes("await requireEmployee();"))
      .map((action) => action.name);

    assert.deepEqual(unguarded, [], `these reach a client's page with no session check: ${unguarded.join(", ")}`);
  });
});
