/**
 * Surfaces this build hides from the owner. The code behind each stays wired,
 * so bringing one back is flipping its switch here and nothing else.
 */

/** Developer tools on Settings → Prerequisites: the git and Node.js rows, and
 *  every agent engine this build doesn't offer (BUILD_ENGINES). Owners only need
 *  Claude Code, uv and MemPalace; the rest read as problems ("NOT SET UP") that
 *  change nothing they see. git only keeps the office's own history and Node is
 *  covered by the app's bundled copy (owner, 2026-09-25). */
export const SHOW_DEV_TOOLS = false;

/** Automatic failure reports (docs/designs/auto-report-failures.md): failures
 *  the repo owners can fix in code are filed to GitHub, always on with no
 *  switch (owner D14) and separate from any usage stats (owner, eng D1);
 *  DO_NOT_TRACK still stops sending. Off turns off detection, the local file
 *  and sending in a release (R9); revoking the key stops sending at once. */
export const AUTO_FAILURE_REPORTS = true;

/** The red close button on a team member's panel.
 *  It stopped the agent mid-task and archived it, with no button to bring it
 *  back and no return on relaunch, behind a confirm that spoke of a "PTY"
 *  (owner, 2026-09-24). Michael never had it. */
export const SHOW_CLOSE_AGENT = false;

/** "Block tools" and "stop after this step" on a team member's panel.
 *  Owners manage the team through Michael; the circuit breaker still
 *  steps in on its own when an agent loops or stalls (owner, 2026-09-25). */
export const SHOW_AGENT_BRAKES = false;

/** "Open a Terminal window here": the open button next to edit on each agent,
 *  and the terminal icon beside each
 *  folder in Michael's Command Center. A developer tool owners don't use
 *  (owner, 2026-09-24). */
export const SHOW_OPEN_TERMINAL = false;

/** The Auto / Pause switch in Michael's Command Center header, which holds
 *  every queued message for every agent. A power-user control owners had no
 *  use for (owner, 2026-09-24). While it is hidden, a pause saved earlier is
 *  cleared at launch, so no one is left with messages held and no switch to
 *  release them. */
export const SHOW_DELIVERY_SWITCH = false;

/** "Explain things simply" in Settings → General. Hidden (owner, 2026-10-02).
 *  The saved audience still applies: agents keep briefing in plain language
 *  when it was on, and nothing changes for an office that never set it. */
export const SHOW_SIMPLE_MODE_SWITCH = false;

/** Who talks to whom: the view tab that drew the team's messages as a graph.
 *  Not useful enough to owners to keep a tab (owner, 2026-12-23). An office
 *  last left on it opens on Office. */
export const SHOW_WHO_TALKS = false;

/** Mailboxes: the Mailboxes block in Settings → Connections, the Email
 *  section on an agent's Capabilities tab, the mailbox option in the hire
 *  wizard, and the mailbox posts and tags on the office floor. While off, no
 *  agent is started with the md-mail server, even with email saved earlier.
 *  On in this build (docs/designs/multi-mailbox.md, plan section 9). */
export const SHOW_MAILBOXES = true;

/** WhatsApp through Bird (docs/designs/whatsapp-channel.md): the WhatsApp
 *  block in Settings, Can check WhatsApp on Capabilities and suggestion cards.
 *  While off, no member is started with md-whatsapp and nothing polls Bird. */
export const SHOW_WHATSAPP = true;

/** Import hire in Add Agent: the "import hire…" button, its explainer and the
 *  "generate one with AI…" prompt. Hidden (owner, 2026-09-27); adding a team
 *  member is the form alone. The import code stays for when it comes back. */
export const SHOW_IMPORT_HIRE = false;

/** The hire wizard's engine chips and raw command line: developer options. A
 *  business owner picks only Best or Fast (hire redesign D3, owner 2026-09-27);
 *  every hire runs on the engine set in Settings. */
export const SHOW_ENGINE_PICKER = false;

/** GitHub with per member modes through the owner's Claude connector
 *  (docs/designs/github-connector-modes.md). While off, a GitHub connector is
 *  never granted: agents start without it and every call is refused (eng V4). */
export const SHOW_GITHUB = true;
/** Local git for members with GitHub repos: a working copy and pushes through
 *  the app (docs/designs/github-local-git.md). Off: GitHub's own tools only. */
export const SHOW_LOCAL_GIT = true;

/** People and areas in Settings (docs/designs/office-for-several-people.md,
 *  step 1): who runs which agents, who can view them, and people joining from
 *  their own computers. On in releases since 0.7.8 (owner, 2026-12-31). Off
 *  hides it all there, and setup no longer offers Join an office. */
export const SHOW_PEOPLE = true;

/** The relay, for people who work from outside the office (relay/README.md;
 *  step 9 of the same design). Online since 2026-12-29. An office contacts it
 *  only while someone may come from outside. Copies of the app keep this
 *  address for good, so it must go on answering. Empty turns it off. */
export const RELAY_URL = 'https://relay.dontbemichael.com';

/** Google Workspace through the app's own Google sign-in
 *  (docs/designs/google-workspace.md): the Google block in Settings, Google on
 *  Capabilities and md-google. Sign in also needs the build's Google key. */
export const SHOW_GOOGLE = true;

/** Replies that cover every part (docs/designs/mixed-topic-messages.md, owner
 *  D1, 2026-12-18): the app checks each reply to an email, a WhatsApp message
 *  or the owner with the messages it answers, and sends back one that skips a
 *  part. Off restores today's send paths; the house rule text stays. */
export const REPLY_CHECK = true;
