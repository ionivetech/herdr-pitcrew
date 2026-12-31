// Fictional projects and work. `done` tasks start finished; the others play when their turn comes.
// A step: {kind, text, out?, ok?, ms?, write?: {file: text}} or {ask}. Writes are real, so diffs and reviews are too.
const LINKS = `export async function openLink(token: string) {
  const link = await db.links.find(token);
  return pay(link.order);
}

export async function createLink(order: string) {
  return db.links.insert({ order, token: randomToken() });
}
`;
const LINKS_DONE = `export async function openLink(token: string) {
  // Claim and check in one query, so two clicks can't both pass.
  const link = await db.links.claim(token, new Date());
  if (!link) return showUsedLink();
  return pay(link.order);
}

export async function createLink(order: string) {
  return db.links.insert({ order, token: randomToken(), usedAt: null });
}
`;
const mail = (line) => `<p>Hi {{name}},</p>\n<p>${line}</p>\n<p><a href="{{link}}">Pay now</a></p>\n`;
const GUIDE = "# Docs\n\n## Setup\n\n1. Install the package.\n2. Add your key to the settings.\n3. Run the first check.\n\n## Reference\n\nSee the pages on the left.\n";

// The files each project starts with.
export const REPOS = {
  "acme-shop": { "src/checkout/links.ts": LINKS, "src/checkout/pay.ts": "export function pay(order: string) {\n  return gateway.charge(order);\n}\n", "test/links.test.ts": "test(\"opens a link\", async () => {\n  expect(await openLink(\"a\")).toBeDefined();\n});\n" },
  "acme-web": { "src/routes.ts": "export const routes = {\n  \"/pay/:token\": PayPage,\n};\n" },
  "acme-mail": { "templates/invoice.html": mail("Your invoice is ready."), "templates/reminder.html": mail("A payment is still open.") },
  "billing-api": { "src/export.ts": "export async function exportInvoices(res: Response) {\n  const rows = await db.invoices.all();\n  res.send(toCsv(rows));\n}\n" },
  "billing-web": { "src/DownloadButton.tsx": "export function DownloadButton() {\n  return <button onClick={download}>Download</button>;\n}\n" },
  "mobile-app": { "src/photo/picker.ts": "export async function pickPhoto() {\n  return ImagePicker.open();\n}\n" },
  "docs-site": { "docs/index.md": GUIDE, "docs/nav.json": "{\n  \"pages\": [\"index\"]\n}\n", "package.json": "{\n  \"name\": \"docs-site\",\n  \"scripts\": { \"test\": \"check-links docs\" }\n}\n" },
};

const PLAIN_GUIDE = "# Setup\n\n1. Install the package.\n2. Add your key to the settings.\n3. Run the first check.\n";
const NAV = "{\n  \"pages\": [\"index\", \"setup\"],\n  \"redirects\": { \"/#setup\": \"/setup\" }\n}\n", INDEX = "# Docs\n\nNew here? Start with [Setup](setup.md).\n\n## Reference\n\nSee the pages on the left.\n";

export const SCENES = {
  shop: {
    space: "acme-shop", ago: 14, approved: true,
    lead: { goal: "Make checkout links single use, so a leaked link can't be paid twice.", tokens: 61000, log: ["I'll split this into five tasks: one search, three changes, one review.", "- plan approved", "The search is back: tokens are created in one place and read in three. Workers have what they need."] },
    tasks: [
      { id: "t1", title: "Find every use of the checkout token", role: "scout", model: "haiku", repo: "acme-shop", done: 3, tokens: 31000,
        brief: "List every place that creates or reads a checkout token, with file and line. Don't change anything.",
        steps: [{ kind: "search", text: "checkout token, in 412 files", out: "src/checkout/links.ts:2   reads\nsrc/checkout/links.ts:7   creates\nsrc/checkout/pay.ts:1     reads the order\ntest/links.test.ts:2      reads" }, { kind: "read", text: "src/checkout/links.ts" }, { kind: "read", text: "src/checkout/pay.ts" }, { kind: "note", text: "Email links go through openLink too, so they need no change of their own." }],
        summary: { result: "One place creates the token and three read it. All of them go through src/checkout/links.ts.", why: "The links in emails use the same reader, so one fix covers them." } },
      { id: "t2", title: "Store when a link was used", role: "worker", model: "sonnet", repo: "acme-shop", branch: "crew/used-at", done: 6, tokens: 58000,
        brief: "Record when a link is used and refuse a second use. Two clicks at the same moment must not both pass. Add a migration and tests.",
        steps: [{ kind: "read", text: "src/checkout/links.ts" }, { kind: "edit", text: "migrations/014_used_at.sql", write: { "migrations/014_used_at.sql": "ALTER TABLE checkout_links ADD COLUMN used_at timestamptz;\nCREATE INDEX checkout_links_unused ON checkout_links (token) WHERE used_at IS NULL;\n" } },
          { kind: "edit", text: "src/checkout/links.ts", write: { "src/checkout/links.ts": LINKS_DONE } },
          { kind: "run", text: "npm test", ok: false, out: "✗ refuses a second use\n  Expected: \"used\"   Received: \"paid\"\n13 passed, 1 failed" },
          { kind: "note", text: "The check and the write were two queries, so a second click could slip between them. Moving both into one." },
          { kind: "edit", text: "test/links.test.ts", write: { "test/links.test.ts": "test(\"opens a link\", async () => {\n  expect(await openLink(\"a\")).toBeDefined();\n});\n\ntest(\"refuses a second use\", async () => {\n  const [one, two] = await Promise.all([openLink(\"b\"), openLink(\"b\")]);\n  expect([one, two].filter(isPaid)).toHaveLength(1);\n});\n" } },
          { kind: "run", text: "npm test", ok: true, out: "✓ opens a link\n✓ refuses a second use\n14 passed" }],
        summary: { result: "Links now record when they were used, and a second use is refused.", why: "The check and the write happen in one query, so two clicks at once can't both pass.", tests: "14 passed", left: "Run migration 014 before the deploy." } },
      { id: "t3", title: "Show a clear page for used links", role: "worker", model: "sonnet", repo: "acme-web", branch: "crew/used-link-page", after: ["t1"], startAgo: 4,
        brief: "Build the page people see when a link was already used. Ask what it should show if that is not clear.",
        steps: [{ kind: "read", text: "src/routes.ts", ms: 900 }, { ask: { text: "What should a customer see when they open a link that was already used?", options: [{ label: "Show the paid order", note: "Friendly, but anyone with the link sees the order" }, { label: "Ask them to sign in", note: "Order details stay private", pick: true }, { label: "Just say it expired", note: "Smallest change, may confuse people who paid" }] } },
          { kind: "edit", text: "src/pages/used-link.tsx", ms: 5000, write: { "src/pages/used-link.tsx": "export function UsedLinkPage() {\n  return (\n    <Page title=\"This link was already used\">\n      <p>Sign in to see your order.</p>\n      <SignInButton />\n    </Page>\n  );\n}\n" } },
          { kind: "edit", text: "src/routes.ts", ms: 3000, write: { "src/routes.ts": "export const routes = {\n  \"/pay/:token\": PayPage,\n  \"/pay/used\": UsedLinkPage,\n};\n" } }, { kind: "run", text: "npm test -- pages", ms: 4000, ok: true, out: "9 passed" }],
        summary: { result: "Used links now open their own page, and it follows your choice.", why: "It reuses the sign-in page's layout, so there is no new design to maintain.", tests: "9 passed" } },
      { id: "t4", title: "Update the emails that carry the link", role: "worker", model: "sonnet", repo: "acme-mail", branch: "crew/link-copy", after: ["t1"], startAgo: 3,
        brief: "Say in every email with a payment link that the link works once. One short sentence.",
        steps: [{ kind: "search", text: "{{link}} in templates", ms: 6000, out: "templates/invoice.html\ntemplates/reminder.html" }, { kind: "edit", text: "templates/invoice.html", ms: 45000, write: { "templates/invoice.html": mail("Your invoice is ready. The link below works once.") } },
          { kind: "edit", text: "templates/reminder.html", ms: 45000, write: { "templates/reminder.html": mail("A payment is still open. The link below works once.") } }, { kind: "run", text: "npm run previews", ms: 30000, ok: true, out: "4 previews match" }],
        summary: { result: "Both emails now say the link works once.", tests: "4 previews match", left: "The French text needs a native reader." } },
      { id: "t5", title: "Review the payment change", role: "reviewer", model: "opus", repo: "acme-shop", after: ["t2", "t3", "t4"], brief: "Read the three changes together. Look for a way to pay twice.",
        steps: [{ kind: "read", text: "the changes from 3 tasks", ms: 6000 }, { kind: "run", text: "two payments at the same moment", ms: 6000, ok: true, out: "1 paid, 1 refused" }], summary: { result: "No blocking problems. Paying twice at the same moment is refused.", left: "Consider removing links older than a year." } }],
    report: { result: "Checkout links now work once. A second use shows the page you chose, and the emails say so.", tests: "27 passed across three repos", left: "Run migration 014 first, and have the French email text checked.", commit: "Make checkout links single use" },
  },
  billing: {
    space: "billing-api", ago: 2, approved: false,
    lead: { goal: "Invoices over 10,000 rows time out. Make the export reliable.", tokens: 34000, log: ["The export builds the whole file in memory before sending it.", "I have a plan: measure first, then stream the rows. It's in the Crew panel for you to approve."] },
    tasks: [
      { id: "t1", title: "Measure where the export spends its time", role: "scout", model: "haiku", repo: "billing-api", brief: "Time an export of 20,000 rows and say which part is slow. Don't change anything.", steps: [{ kind: "read", text: "src/export.ts", ms: 2500 }, { kind: "run", text: "export of 20,000 rows, timed", ms: 5000, ok: true, out: "query   27.4 s\nto CSV   1.9 s\nsend     0.4 s" }], summary: { result: "92% of the time is one query that loads every row at once." } },
      { id: "t2", title: "Stream rows instead of loading them all", role: "worker", model: "sonnet", repo: "billing-api", after: ["t1"], brief: "Send rows while they are read, so size no longer matters. Keep the file format the same.", steps: [{ kind: "edit", text: "src/export.ts", ms: 6000, write: { "src/export.ts": "const PAGE = 500;\n\nexport async function exportInvoices(res: Response) {\n  res.write(csvHeader());\n  for await (const rows of db.invoices.pages(PAGE)) {\n    res.write(toCsv(rows));\n  }\n  res.end();\n}\n" } }, { kind: "run", text: "npm test -- export", ms: 5000, ok: true, out: "22 passed" }], summary: { result: "Exports now send rows as they are read. 20,000 rows take 6 seconds.", why: "Memory stays flat, so size no longer matters.", tests: "22 passed" } },
      { id: "t3", title: "Show progress on the download button", role: "worker", model: "sonnet", repo: "billing-web", after: ["t1"], brief: "Show how far the export is, and let people cancel it.", steps: [{ kind: "edit", text: "src/DownloadButton.tsx", ms: 8000, write: { "src/DownloadButton.tsx": "export function DownloadButton() {\n  const { progress, start, cancel } = useExport();\n  if (progress === null) return <button onClick={start}>Download</button>;\n  return <button onClick={cancel}>{progress}% · Cancel</button>;\n}\n" } }, { kind: "run", text: "npm test -- button", ms: 3000, ok: true, out: "6 passed" }], summary: { result: "The button shows how far the export is and can be cancelled.", tests: "6 passed" } }],
    report: { result: "Large exports finish in seconds and show their progress.", tests: "28 passed", commit: "Stream invoice exports and show progress" },
  },
  mobile: {
    space: "mobile-app", ago: 95, approved: true, finished: 40,
    lead: { goal: "Fix the crash when a photo is picked without permission.", tokens: 42000, log: ["Both tasks are finished. The report is in the Crew panel."] },
    tasks: [
      { id: "t1", title: "Ask for photo access before opening the picker", role: "worker", model: "sonnet", repo: "mobile-app", branch: "crew/photo-access", done: 21, tokens: 47000, brief: "Ask for access first. If it was refused, explain how to turn it on instead of crashing.",
        steps: [{ kind: "run", text: "the picker without permission", ok: false, out: "TypeError: undefined is not an object (photo.uri)\n  at pickPhoto (picker.ts:2)" }, { kind: "read", text: "src/photo/picker.ts" }, { kind: "edit", text: "src/photo/picker.ts", write: { "src/photo/picker.ts": "export async function pickPhoto() {\n  const access = await ImagePicker.requestAccess();\n  if (access !== \"granted\") return showAccessHelp();\n  return ImagePicker.open();\n}\n" } }, { kind: "edit", text: "src/photo/access-help.ts", write: { "src/photo/access-help.ts": "export function showAccessHelp() {\n  return Alert.show(\"Photo access is off\", \"Turn it on in Settings to pick a photo.\");\n}\n" } }, { kind: "run", text: "npm test", ok: true, out: "11 passed" }],
        summary: { result: "The app asks first, and explains how to turn access on if it was refused.", why: "The picker returned nothing without access, and the next line expected a photo.", tests: "11 passed", left: "Try it once on a real phone." } },
      { id: "t2", title: "Review the permission flow", role: "reviewer", model: "opus", repo: "mobile-app", done: 12, tokens: 38000, brief: "Check the change, and what happens when access is refused twice.", steps: [{ kind: "read", text: "the change to src/photo" }, { kind: "run", text: "refuse access twice", ok: true, out: "The help shows both times" }], summary: { result: "No blocking problems. Refusing twice is handled too." } }],
    report: { result: "Picking a photo without permission no longer crashes. People see how to turn access on.", tests: "11 passed", left: "Try it once on a real phone.", commit: "Ask for photo access before opening the picker" },
    earlier: [{ goal: "Speed up the first launch", ended: 26, report: { result: "First launch went from 3.1 to 1.4 seconds by loading fonts later." } }],
  },
  // Started from the Crew panel, with whatever goal was typed. `id` is the same work in Indonesian.
  en: {
    words: { look: "Let me look around before I plan.", plan: "I have a plan. It's in the Crew panel for you to approve.", start: "Thanks. Starting the workers now.", noted: "Noted. I'll pass this on to the tasks it affects.", got: "Got it, I'll take that into account.", choice: "Going with" },
    lead: {}, tasks: [
      { id: "t1", title: "Find what this touches", role: "scout", model: "haiku", brief: "List the files this needs, and what links to them. Don't change anything.", steps: [{ kind: "search", text: "setup, in docs", ms: 3000, out: "docs/index.md:3\ndocs/nav.json:2" }, { kind: "read", text: "docs/index.md", ms: 1500 }], summary: { result: "Two files matter for this. Nothing else depends on them." } },
      { id: "t2", title: "Make the change", role: "worker", model: "sonnet", after: ["t1"], brief: "Move the content, update the menu and check every link. Ask before breaking an old address.", steps: [{ ask: { text: "Should old links to this section keep working?", options: [{ label: "Yes, redirect them", note: "Bookmarks keep working", pick: true }, { label: "No, only new links", note: "Smaller change" }] } }, { kind: "edit", text: "docs/setup.md", ms: 3000, write: { "docs/setup.md": PLAIN_GUIDE } }, { kind: "edit", text: "docs/index.md", ms: 2000, write: { "docs/index.md": INDEX } }, { kind: "edit", text: "docs/nav.json", ms: 2000, write: { "docs/nav.json": NAV } }, { kind: "run", text: "npm test", ms: 2500, ok: true, out: "8 links checked\n8 passed" }], summary: { result: "The section has its own page, and old links follow your choice.", why: "The menu file already supports redirects, so no new code was needed.", tests: "8 passed" } },
      { id: "t3", title: "Review the change", role: "reviewer", model: "opus", after: ["t2"], brief: "Read the change and open every link once.", steps: [{ kind: "read", text: "the change to 3 files", ms: 4000 }], summary: { result: "No blocking problems." } }],
    report: { result: "The section now has its own page, and every link works.", tests: "8 passed" },
  },
  id: {
    words: { look: "Aku lihat dulu proyeknya sebelum menyusun rencana.", plan: "Rencananya sudah siap. Silakan setujui di panel Crew.", start: "Siap. Worker mulai bekerja sekarang.", noted: "Aku catat, dan kuteruskan ke tugas yang terkait.", got: "Oke, itu kuperhitungkan.", choice: "Aku pilih" },
    lead: {}, tasks: [
      { id: "t1", title: "Cari bagian yang terdampak", role: "scout", model: "haiku", brief: "Daftar file yang perlu diubah dan apa saja yang menautkannya. Jangan ubah apa pun.", steps: [{ kind: "search", text: "setup, di docs", ms: 3000, out: "docs/index.md:3\ndocs/nav.json:2" }, { kind: "read", text: "docs/index.md", ms: 1500 }], summary: { result: "Ada dua file yang perlu diubah. Tidak ada bagian lain yang bergantung padanya." } },
      { id: "t2", title: "Kerjakan perubahannya", role: "worker", model: "sonnet", after: ["t1"], brief: "Pindahkan isinya, perbarui menu, lalu cek semua tautan. Tanya dulu sebelum mematikan alamat lama.", steps: [{ ask: { text: "Apakah tautan lama ke bagian ini harus tetap berfungsi?", options: [{ label: "Ya, alihkan", note: "Bookmark lama tetap jalan", pick: true }, { label: "Tidak, tautan baru saja", note: "Perubahannya lebih kecil" }] } }, { kind: "edit", text: "docs/setup.md", ms: 3000, write: { "docs/setup.md": PLAIN_GUIDE } }, { kind: "edit", text: "docs/index.md", ms: 2000, write: { "docs/index.md": INDEX } }, { kind: "edit", text: "docs/nav.json", ms: 2000, write: { "docs/nav.json": NAV } }, { kind: "run", text: "npm test", ms: 2500, ok: true, out: "8 links checked\n8 passed" }], summary: { result: "Bagian itu sudah punya halaman sendiri, dan tautan lama mengikuti pilihanmu.", why: "File menu sudah mendukung pengalihan, jadi tidak perlu kode baru.", tests: "8 lolos" } },
      { id: "t3", title: "Periksa perubahannya", role: "reviewer", model: "opus", after: ["t2"], brief: "Baca perubahannya dan buka setiap tautan sekali.", steps: [{ kind: "read", text: "perubahan di 3 file", ms: 4000 }], summary: { result: "Tidak ada masalah yang menghambat." } }],
    report: { result: "Bagian itu sekarang punya halaman sendiri, dan semua tautan berfungsi.", tests: "8 lolos" },
  },
};
