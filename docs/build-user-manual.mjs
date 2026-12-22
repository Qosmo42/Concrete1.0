// Generates docs/USER-MANUAL.docx from the operator manual structure.
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  AlignmentType, BorderStyle, Document, Footer, Header, HeadingLevel,
  Packer, PageNumber, Paragraph, Table, TableCell, TableRow,
  TextRun, VerticalAlign, WidthType, ShadingType,
} from 'docx';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, 'USER-MANUAL.docx');

const teal = '0F766E';
const ink = '111318';
const mute = '5B6170';
const line = 'D6D3D1';
const brick = '8D1203';

const border = { style: BorderStyle.SINGLE, size: 4, color: line };
const borders = { top: border, bottom: border, left: border, right: border };
const W = 9360;

const p = (text, opts = {}) => new Paragraph({
  spacing: { after: 160, line: 276 },
  ...opts,
  children: [new TextRun({ text, font: 'Arial', size: 22, color: ink, ...opts.run })],
});
const h = (text, level) => new Paragraph({
  heading: level,
  spacing: { before: level === HeadingLevel.HEADING_1 ? 360 : 280, after: 140 },
  children: [new TextRun({ text, font: 'Arial', bold: true, color: level === HeadingLevel.HEADING_1 ? brick : teal, size: level === HeadingLevel.HEADING_1 ? 36 : 28 })],
});
const muted = (text) => p(text, { run: { size: 20, color: mute, italics: true } });
const bullet = (text) => new Paragraph({
  spacing: { after: 80 },
  indent: { left: 360 },
  children: [new TextRun({ text: '- ' + text, font: 'Arial', size: 22, color: ink })],
});
const cell = (text, width, header = false) => new TableCell({
  borders,
  width: { size: width, type: WidthType.DXA },
  shading: { fill: header ? '111318' : 'FFFFFF', type: ShadingType.CLEAR },
  margins: { top: 60, bottom: 60, left: 80, right: 80 },
  verticalAlign: VerticalAlign.CENTER,
  children: [new Paragraph({
    children: [new TextRun({ text, font: 'Arial', size: 18, bold: header, color: header ? 'F4F1EA' : ink })],
  })],
});
const table = (headers, rows, widths) => new Table({
  width: { size: W, type: WidthType.DXA },
  columnWidths: widths,
  rows: [
    new TableRow({ children: headers.map((t, i) => cell(t, widths[i], true)) }),
    ...rows.map((r) => new TableRow({ children: r.map((t, i) => cell(t, widths[i])) })),
  ],
});

const children = [
  new Paragraph({
    spacing: { after: 80 },
    children: [new TextRun({ text: 'SUPREME ROOFING LLC', font: 'Arial', size: 18, bold: true, color: teal, characterSpacing: 240 })],
  }),
  new Paragraph({
    spacing: { after: 80 },
    children: [new TextRun({ text: 'Studio — User manual', font: 'Arial', size: 48, bold: true, color: brick })],
  }),
  muted('Palatine, IL  ·  IL #104.018326  ·  (847) 787-7363  ·  December 20, 2026'),
  muted('The app is in English. Button names in this manual match the screen.'),
  p('Open http://127.0.0.1:9920/  ·  If you do not see changes: Ctrl+F5 or ?v=20 on the URL.'),

  h('1. What this is', HeadingLevel.HEADING_1),
  p('One place for the commercial-roofing CRM, the piece studio (Plan / Build / Approve), the posting queue with a Chicago timer, and the n8n marketing minds team (tag supreme-roofing).'),
  p('The book lives on this machine: studio/data/db.json. n8n is not the database; it asks Studio over HTTP.'),
  p('It does not: take payment (Stripe is not connected), send live SMS or email, invent Google reviews, or publish to LinkedIn, Facebook, or Telegram.'),

  h('2. Start it', HeadingLevel.HEADING_1),
  bullet('Studio: in the studio folder, node tools/preview.mjs → port 9920.'),
  bullet('n8n: Docker on 5678. The n8n live dot at top right confirms API + network.'),
  bullet('Settings → Connect APIs: DeepSeek, n8n API key, Publish Router. Test.'),
  p('If n8n is down you can still Plan/Build locally; there will be no live publish and no Automate.'),

  h('3. Sidebar tour', HeadingLevel.HEADING_1),
  table(
    ['Menu', 'What you see'],
    [
      ['Dashboard', 'Pipeline and spine events'],
      ['Conversations', 'Threads (log only)'],
      ['Calendars', 'Inspections'],
      ['Contacts', 'Records. DNC always wins'],
      ['Opportunities', 'New Lead → Won/Lost'],
      ['Marketing', 'Week, Plan/Build, pieces'],
      ['Automation', 'Marketing minds + n8n canvas'],
      ['Sites', 'Public /book form'],
      ['Reputation', 'Ask for a review (Google Search; no GBP)'],
      ['Reporting', 'Real counts'],
      ['Settings', 'APIs'],
    ],
    [2800, 6560],
  ),

  h('4. Create a piece (Marketing)', HeadingLevel.HEADING_1),
  bullet('New piece.'),
  bullet('Choose Plan (fields, no art) or Build (art).'),
  bullet('Channel: Instagram / TikTok / YouTube.'),
  bullet('Brief. The engine writes the 14 fields in English.'),
  bullet('Optional: Jobsite reference (real roof photo).'),
  bullet('PNG still or MP4 reel. Run plan or Build piece.'),
  p('The 14 fields live on the right. Plan fills them. Build uses them. They are not the approved caption.'),
  p('This week (empty composer) is the Mon-Sun posting board. Pills show what is connected (teal = on). Install minds puts the n8n team on this book; it does not turn the queue on.'),

  h('5. Approve, Discard, publish now', HeadingLevel.HEADING_1),
  table(
    ['Button', 'Effect'],
    [
      ['Approve', 'Hash. Ready for the queue or publish'],
      ['Discard', 'Does not post. Leaves the line. Memory Reject'],
      ['Add to posting queue', 'Enters the line (requires Approve)'],
      ['Publish instagram (or TT/YT)', 'Fire now to Publish Router'],
      ['To CRM', 'Creates an opportunity on the spine'],
      ['Delete piece', 'Removes it from the book'],
    ],
    [3600, 5760],
  ),
  p('If you change copy after Approve, approve again.'),

  h('6. Posting queue', HeadingLevel.HEADING_1),
  p('Marketing → Posting queue  (#/marketing/queue).'),
  bullet('Ready on the left: Add or Add all approved. Discarded below: they are not posted.'),
  bullet('Center: the line. Times in CT. Posted stays marked.'),
  bullet('Right: interval (30m-1d or minutes), First post (Chicago), Save timer.'),
  bullet('Turn on when you want n8n to start. Pause queue to stop.'),
  bullet('Post due now forces the tick. If something is overdue and the queue is On, it publishes for real.'),
  p('Nothing publishes while the queue is Off. Automate also does not turn the timer on.'),

  h('7. Automate and the minds', HeadingLevel.HEADING_1),
  p('Automate button (Marketing, Queue, or Automation). Installs the team in n8n and, if the line is empty, lines up approved pieces.'),
  table(
    ['Card', 'Job'],
    [
      ['Floor chief', 'One brief → one piece, stops at Polar'],
      ['Prompt architect', '14 fields for a real Palatine roof'],
      ['Function engine', 'Cognitive DeepSeek functions'],
      ['Week desk', 'Monday 07:00 CT builds the week. Does not post'],
      ['Publisher', 'Instagram, TikTok, YouTube'],
      ['Morning brief', '08:00 CT daily brief'],
      ['Sales handoff', 'Note to the CRM'],
      ['Network reviewer', 'Craft score. Does not invent views'],
      ['Quality auditor', 'Blocks deformed 14D and illegal claims'],
      ['Sight OCR', 'Looks at the PNG/MP4 for lettering and dark opens'],
      ['Creative director', 'Hook, scripts, what a facility director wants to see'],
      ['Meta observer', 'Learns from Approve/Discard. Does not post'],
    ],
    [3200, 6160],
  ),
  p('Click a card: the n8n canvas is that mind. On the right: how it talks, memory, DB file, MCP, last thoughts. Run floor chief (bottom) fires the orchestrator. Run quality gate scores Auditor, Sight OCR, and Creative director on the open piece.'),

  h('8. Where everything lives', HeadingLevel.HEADING_1),
  table(
    ['Question', 'Answer'],
    [
      ['Where is memory?', 'data/db.json → memory/*. Approve and Discard write it. Automation lists it.'],
      ['Where is the database?', 'The same data/db.json. Pieces, approvals, queue, contacts, KB.'],
      ['How does n8n think?', 'Workflows. Trail in audit/n8n/events/* and Last thoughts.'],
      ['How does it contact MCP?', 'Studio is not an MCP client. n8n can serve /mcp-server/http. Production = webhooks.'],
      ['Who actually posts?', 'Publish Router in n8n, fired by the Studio timer or by Publish now.'],
    ],
    [3200, 6160],
  ),

  h('9. CRM and inspections', HeadingLevel.HEADING_1),
  bullet('+ Add → Contact or Inspection.'),
  bullet('Setter outcome: only Yes — inspection books.'),
  bullet('Do not contact = DNC. Wins against everything.'),
  bullet('/book (Sites) is the public form. DNC phone → error, nothing is created.'),

  h('10. Settings', HeadingLevel.HEADING_1),
  p('Connect → Test. Keys never leave this machine.'),
  p('Minimum for live marketing: DeepSeek (or another copy engine), n8n API key, n8n Publish Router (Automate wires it). Meta / TikTok / YouTube tokens: in n8n.'),

  h('11. If something fails', HeadingLevel.HEADING_1),
  table(
    ['Symptom', 'Look at'],
    [
      ['n8n grey', 'Docker 5678. Settings → n8n API Test'],
      ['Plan does not fill fields', 'Plan mode. Prompt Architect. DeepSeek Test'],
      ['Build with no image', 'Provider connected. FFmpeg for MP4'],
      ['Add to posting queue grey', 'Approve first. Is it discarded?'],
      ['Turn on and nothing posts', 'Due in the future? Publish Router? Wait 30s or Post due now'],
      ['Blank n8n iframe (Firefox)', 'Use /n8n-live/, not 5678 inside 9920'],
      ['Posted at the wrong time', 'Pause queue. Check First post CT'],
    ],
    [3600, 5760],
  ),
  p('Test queue: leave it Off until Polar wants it live.'),

  h('12. Do not touch', HeadingLevel.HEADING_1),
  bullet('Supreme Adjusting marketing-ai folder (ports 9910/9911).'),
  bullet('n8n workflows without tag supreme-roofing.'),
  bullet('Restoring Desk / Stage / Dispatch.'),
  bullet('Inventing reviews, jobs, or revenue in copy.'),
  p('License on every public piece: IL #104.018326. Phone (847) 787-7363.'),
];

const doc = new Document({
  styles: {
    default: { document: { run: { font: 'Arial', size: 22 } } },
    paragraphStyles: [
      { id: 'Heading1', name: 'Heading 1', basedOn: 'Normal', next: 'Normal', quickFormat: true,
        run: { font: 'Arial', size: 36, bold: true, color: brick },
        paragraph: { spacing: { before: 360, after: 140 }, outlineLevel: 0 } },
      { id: 'Heading2', name: 'Heading 2', basedOn: 'Normal', next: 'Normal', quickFormat: true,
        run: { font: 'Arial', size: 28, bold: true, color: teal },
        paragraph: { spacing: { before: 280, after: 120 }, outlineLevel: 1 } },
    ],
  },
  sections: [{
    properties: {
      page: {
        size: { width: 12240, height: 15840 },
        margin: { top: 1080, right: 1080, bottom: 1080, left: 1080 },
      },
    },
    headers: {
      default: new Header({
        children: [new Paragraph({
          children: [
            new TextRun({ text: 'Supreme Roofing Studio', font: 'Arial', size: 18, bold: true, color: teal }),
            new TextRun({ text: '   ·   User manual', font: 'Arial', size: 18, color: mute }),
          ],
        })],
      }),
    },
    footers: {
      default: new Footer({
        children: [new Paragraph({
          children: [
            new TextRun({ text: 'IL #104.018326  ·  (847) 787-7363  ·  ', font: 'Arial', size: 16, color: mute }),
            new TextRun({ children: [PageNumber.CURRENT], font: 'Arial', size: 16, color: mute }),
          ],
        })],
      }),
    },
    children,
  }],
});

const buf = await Packer.toBuffer(doc);
writeFileSync(out, buf);
console.log('wrote', out, buf.length, 'bytes');
