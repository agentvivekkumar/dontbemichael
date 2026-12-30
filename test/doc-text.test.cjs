'use strict';

/**
 * Reading an owner's real documents into the knowledge store.
 *
 * The bug this guards: a Word file was indexed as its zip bytes, the upload
 * reported success, and nothing in it was ever searchable. PDFs silently needed
 * a `pdftotext` binary most owners don't have. Every fixture here is a REAL
 * file in its real format, built at test time, and the end-to-end cases go
 * extract → ingest → search: a pass means an agent's search finds the words.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { zipSync, strToU8 } = require('fflate');
const loadTs = require('./load-ts.cjs');

const { extractDocumentText, withoutEditNote, MAX_PDF_PAGES } = loadTs('src/main/docText.ts');
const kg = require('../src/main/kg-core.cjs');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'doc-text-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const write = (name, data) => {
  const p = path.join(tmp, name);
  fs.writeFileSync(p, data);
  return p;
};
const zip = (name, files) =>
  write(name, Buffer.from(zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])))));

// ─── Fixture builders: genuine Office Open XML and PDF ───────────────────────

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const para = (...runs) => `<w:p><w:pPr><w:tabs><w:tab w:val="left" w:pos="720"/></w:tabs></w:pPr>${runs.join('')}</w:p>`;
const run = (t) => `<w:r><w:t xml:space="preserve">${t}</w:t></w:r>`;

function docx(name, bodyParas, extra = {}) {
  return zip(name, {
    '[Content_Types].xml': '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>',
    'word/document.xml': `<?xml version="1.0"?><w:document ${W}><w:body>${bodyParas.join('')}</w:body></w:document>`,
    ...extra
  });
}

const A = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"';
const slideXml = (...lines) =>
  `<?xml version="1.0"?><p:sld ${A}><p:txBody>${lines.map((l) => `<a:p><a:r><a:t>${l}</a:t></a:r></a:p>`).join('')}</p:txBody></p:sld>`;

/** A PDF with one line of text on each page. */
function pdfPages(name, lines) {
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  const kids = [];
  for (const line of lines) {
    const stream = `BT /F1 12 Tf 72 720 Td (${line}) Tj ET`;
    objs.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${objs.length} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`);
    kids.push(`${objs.length} 0 R`);
  }
  objs[1] = `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${kids.length} >>`;
  let out = '%PDF-1.4\n';
  const offsets = [];
  objs.forEach((o, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return write(name, Buffer.from(out, 'latin1'));
}

function pdf(name, contentStream) {
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${contentStream.length} >>\nstream\n${contentStream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'
  ];
  let out = '%PDF-1.4\n';
  const offsets = [];
  objs.forEach((o, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return write(name, Buffer.from(out, 'latin1'));
}

// ─── Word ────────────────────────────────────────────────────────────────────

test('Word: paragraphs, tabs and escaped characters come through as text', async () => {
  const p = docx('policy.docx', [
    para(run('Returns &amp; Refunds')),
    para(run('Item'), '<w:r><w:tab/></w:r>', run('Window')),
    para(run('Refunds within 30 days with a receipt.'))
  ]);
  const r = await extractDocumentText(p);
  assert.equal(r.kind, 'text');
  // A blank line between paragraphs, so a markdown copy keeps them apart.
  assert.equal(r.text, 'Returns & Refunds\n\nItem\tWindow\n\nRefunds within 30 days with a receipt.');
  assert.equal(r.extractor, 'docx-xml@1');
});

test('Word: headings, bulleted and numbered lists and tables keep their shape as markdown', async () => {
  // Value: protects=a customer's Word document copied by an agent reads like the original (owner, 2026-11-05: a workflow document came out as one run of text); fails_when=headings, list markers, nesting or the table are dropped, or a translated heading style is missed; why_new=owner 2026-11-05; seam=real docx parts
  const styled = (style, ...runs) => `<w:p><w:pPr><w:pStyle w:val="${style}"/></w:pPr>${runs.join('')}</w:p>`;
  const item = (numId, level, text) =>
    `<w:p><w:pPr><w:pStyle w:val="ListParagraph"/><w:numPr><w:ilvl w:val="${level}"/><w:numId w:val="${numId}"/></w:numPr></w:pPr>${run(text)}</w:p>`;
  const cell = (text) => `<w:tc><w:tcPr/>${para(run(text))}</w:tc>`;
  const r = await extractDocumentText(docx('workflow.docx', [
    styled('Heading1', run('Contact form')),
    styled('berschrift2', run('Goal')),
    para(run('Route patients to the CX team.')),
    item(3, 0, 'Simplify the steps'),
    item(3, 0, 'Tasks go only to the coordinator'),
    item(2, 0, 'Inquiry type dropdown:'),
    item(2, 1, 'Am I a Candidate?'),
    item(2, 1, 'Other'),
    `<w:tbl><w:tblPr/><w:tblGrid/><w:tr>${cell('Branch')}${cell('Actions')}</w:tr><w:tr>${cell('Spam | junk')}${cell('Flag it')}</w:tr></w:tbl>`,
    para(run('After the table.'))
  ], {
    'word/styles.xml': `<w:styles ${W}><w:style w:type="paragraph" w:styleId="berschrift2"><w:name w:val="heading 2"/></w:style></w:styles>`,
    'word/numbering.xml': `<w:numbering ${W}>`
      + '<w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/></w:lvl></w:abstractNum>'
      + '<w:abstractNum w:abstractNumId="1"><w:lvl w:ilvl="0"><w:numFmt w:val="bullet"/></w:lvl><w:lvl w:ilvl="1"><w:numFmt w:val="bullet"/></w:lvl></w:abstractNum>'
      + '<w:num w:numId="3"><w:abstractNumId w:val="0"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num></w:numbering>'
  }));
  assert.equal(r.kind, 'text');
  assert.equal(r.text, [
    '# Contact form',
    '## Goal',
    'Route patients to the CX team.',
    '1. Simplify the steps\n1. Tasks go only to the coordinator\n- Inquiry type dropdown:\n    - Am I a Candidate?\n    - Other',
    '| Branch | Actions |\n| --- | --- |\n| Spam \\| junk | Flag it |',
    'After the table.'
  ].join('\n\n'));
});

test('Word: a table inside a cell stays in that cell, and the document\'s own text never becomes a link or a chip', async () => {
  // Value: protects=a customer table with a table in a cell keeps its rows, and words from an outside document can't render a link that hides where it goes or a file chip (ship review, 2026-11-05); fails_when=rows split on the inner table, or brackets and backticks pass through unescaped; why_new=the first version split nested rows and rendered Word text as live markdown; seam=real docx parts
  const cell = (...paras) => `<w:tc><w:tcPr/>${paras.join('')}</w:tc>`;
  const inner = `<w:tbl><w:tblPr/><w:tr>${cell(para(run('i1')))}${cell(para(run('i2')))}</w:tr><w:tr>${cell(para(run('i3')))}${cell(para(run('i4')))}</w:tr></w:tbl>`;
  const src = docx('nested.docx', [
    `<w:tbl><w:tblPr/><w:tr>${cell(para(run('A')))}${cell(para(run('B')))}</w:tr><w:tr>${cell(para(run('C')), inner, '<w:p/>')}${cell(para(run('D')))}</w:tr></w:tbl>`,
    para(run('See [the invoice](https://example.test/pay) and `/Users/x/secret.txt` \\ here'))
  ]);
  const table = '| A | B |\n| --- | --- |\n| C i1 i2 i3 i4 | D |';
  // Agents and search get the document's own words as written.
  assert.equal((await extractDocumentText(src)).text, [table, 'See [the invoice](https://example.test/pay) and `/Users/x/secret.txt` \\ here'].join('\n\n'));
  // A file tab shows it as markdown, so there its own text is escaped (ship review, 2026-11-05).
  assert.equal((await extractDocumentText(src, { display: true })).text, [
    table,
    'See \\[the invoice\\](https://example.test/pay) and \\`/Users/x/secret.txt\\` \\\\ here'
  ].join('\n\n'));
});

test('Word: a tab STOP definition is not mistaken for a tab character', async () => {
  // Every paragraph above carries <w:tab w:val=.../> in its properties. Only a
  // bare <w:tab/> inside a run is a real tab.
  const r = await extractDocumentText(docx('stops.docx', [para(run('No tab here'))]));
  assert.equal(r.text, 'No tab here');
});

const by = (tag, who, inner, n = 1) => `<w:${tag} w:id="${n}" w:author="${who}" w:date="2026-12-01T10:00:00Z">${inner}</w:${tag}>`;
const cut = (t) => `<w:r><w:delText xml:space="preserve">${t}</w:delText></w:r>`;
const edited = (what) => `This Word file has ${what}, marked in [brackets] where they were made. Tracked changes are proposals until someone accepts them.`;

test('Word: a tracked change shows what was removed, what was added and who did it', async () => {
  // Value: protects=an edited contract never reads as if nothing changed (owner, 2026-12-27: "capped at fees paid" changed to "unlimited" read as plain "Liability is unlimited."); fails_when=deleted words vanish, added words read as the original, or the top line is missing; why_new=owner 2026-12-27; seam=real docx parts
  const src = docx('redline.docx', [
    para(run('Liability is '), by('del', 'Dana Lee', cut('capped at fees paid')), by('ins', 'Dana Lee', run('unlimited')), run('.')),
    para(run('Unchanged.'))
  ]);
  const r = await extractDocumentText(src);
  assert.equal(r.text, [
    edited('2 tracked changes'),
    'Liability is [deleted by Dana Lee: capped at fees paid][added by Dana Lee: unlimited].',
    'Unchanged.'
  ].join('\n\n'));
  // The knowledge store titles a file by its first line, which must stay the document's own.
  assert.match(withoutEditNote(r.text), /^Liability is \[deleted/);
  // In a file tab the marks are plain words too: "[added]" before "(https://...)" must not become a link.
  assert.match((await extractDocumentText(src, { display: true })).text, /\\\[added by Dana Lee: unlimited\\\]\./);
});

test('Word: one edit Word saved in pieces is one mark, and an edit across paragraphs is marked in each', async () => {
  const r = await extractDocumentText(docx('pieces.docx', [
    para(run('Pay '), by('ins', 'A &amp; B', run('within ')), by('ins', 'A &amp; B', run('90'), 2), by('ins', 'A &amp; B', '<w:r><w:tab/></w:r>' + run('days'), 3)),
    `<w:p><w:pPr><w:rPr><w:ins w:id="4" w:author="A &amp; B"/></w:rPr></w:pPr>${by('ins', 'A &amp; B', run('New clause.'), 5)}</w:p>`,
    // Added by one side, struck by the other.
    para(by('ins', 'A &amp; B', by('del', 'Sam', cut('Late fee 5%'), 7), 6)),
    para(run('End'))
  ]));
  assert.equal(r.text, [
    edited('3 tracked changes'),
    'Pay [added by A & B: within 90\tdays]',
    '[added by A & B: New clause.]',
    '[added by A & B, then deleted by Sam: Late fee 5%]',
    'End'
  ].join('\n\n'));
});

test('Word: moved text is marked at both ends, and a deleted or added table row is marked in its cells', async () => {
  const cell = (t) => `<w:tc><w:tcPr/>${para(run(t))}</w:tc>`;
  const r = await extractDocumentText(docx('moved.docx', [
    para('<w:moveFromRangeStart w:id="1" w:author="Dana" w:name="move1"/>', by('moveFrom', 'Dana', run('Clause 9'))),
    para(run('Middle')),
    para(by('moveTo', 'Dana', run('Clause 9'))),
    `<w:tbl><w:tblPr/><w:tr><w:trPr/>${cell('Item')}${cell('Price')}</w:tr>`
      + `<w:tr><w:trPr><w:del w:id="2" w:author="Dana"/></w:trPr>${cell('Setup')}${cell('$100')}</w:tr>`
      + `<w:tr>${cell('Support')}${cell('$50')}</w:tr></w:tbl>`,
    para(run('After'))
  ]));
  assert.equal(r.text, [
    edited('4 tracked changes'),
    '[moved away from here by Dana: Clause 9]',
    'Middle',
    '[moved to here by Dana: Clause 9]',
    '| Item | Price |\n| --- | --- |\n| [deleted by Dana: Setup] | [deleted by Dana: $100] |\n| Support | $50 |',
    'After'
  ].join('\n\n'));
});

test('Word: comments show where they were made, once each, and none is dropped', async () => {
  const comment = (id, who, ...paras) => `<w:comment w:id="${id}" w:author="${who}" w:date="2026-12-01T10:00:00Z">${paras.join('')}</w:comment>`;
  const ref = (id) => `<w:r><w:commentReference w:id="${id}"/></w:r>`;
  const r = await extractDocumentText(docx('comments.docx', [
    para('<w:commentRangeStart w:id="0"/>', run('Net 60'), '<w:commentRangeEnd w:id="0"/>', ref(0), ref(0), run(' applies.'))
  ], {
    'word/comments.xml': `<w:comments ${W}>${comment(0, 'Dana Lee', para(run('We need &lt; 30.')), para(run('Please confirm.')))}${comment(1, 'Sam', para(run('Left with no place')))}</w:comments>`
  }));
  assert.equal(r.text, [
    edited('2 comments'),
    'Net 60[comment by Dana Lee: We need < 30. Please confirm.] applies.',
    '[comment by Sam: Left with no place]'
  ].join('\n\n'));
});

test('Word: a file nobody edited reads exactly as before, and a style tracked as changed is not taken for the current one', async () => {
  const r = await extractDocumentText(docx('plain.docx', [
    `<w:p><w:pPr><w:pPrChange w:id="1" w:author="Dana"><w:pPr><w:pStyle w:val="Heading1"/></w:pPr></w:pPrChange></w:pPr>${run('Body')}</w:p>`
  ]));
  assert.equal(r.text, 'Body');
});

test('old Word formats say when tracked changes cannot be shown', { skip: process.platform !== 'darwin' && 'textutil is on a Mac only' }, async () => {
  // textutil prints an RTF's deleted words as if they were still there.
  const rtf = (name, body) => extractDocumentText(write(name, `{\\rtf1\\ansi ${body}\\par}`));
  assert.match((await rtf('edited.rtf', 'Liability is {\\deleted capped}{\\revised unlimited}.')).text, /^This file has tracked changes that can't be marked here\. Deleted words may read as if they were still there\. Save it as Word \(\.docx\) and read that instead\.\n\nLiability is /);
  assert.equal((await rtf('clean.rtf', 'Liability is capped.{\\deleted0  Fine.}')).text, 'Liability is capped. Fine.');
});

test('Word: footnotes and letterhead headers are searchable too, after the body', async () => {
  const r = await extractDocumentText(docx('letter.docx', [para(run('Body text'))], {
    'word/footnotes.xml': `<w:footnotes ${W}>${para(run('A footnote'))}</w:footnotes>`,
    'word/header1.xml': `<w:hdr ${W}>${para(run('123 Main St, Austin TX'))}</w:hdr>`
  }));
  assert.equal(r.text, 'Body text\n\nA footnote\n\n123 Main St, Austin TX');
});

// ─── PowerPoint ──────────────────────────────────────────────────────────────

test('PowerPoint: files without a presentation manifest retain numeric order, then speaker notes', async () => {
  const r = await extractDocumentText(zip('deck.pptx', {
    'ppt/slides/slide10.xml': slideXml('Ten'),
    'ppt/slides/slide2.xml': slideXml('Two'),
    'ppt/slides/slide1.xml': slideXml('Summer menu', 'Launching June 1'),
    'ppt/notesSlides/notesSlide1.xml': slideXml('Mention the patio')
  }));
  assert.equal(r.kind, 'text');
  assert.equal(r.text, 'Slide 1\nSummer menu\nLaunching June 1\n\nSlide 2\nTwo\n\nSlide 10\nTen\n\nSpeaker notes\nMention the patio');
});

const P = 'xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const SLIDE_REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide';

function presentation(ids) {
  return `<p:presentation ${P}><p:sldIdLst>${ids.map((id, i) => `<p:sldId id="${256 + i}" r:id="${id}"/>`).join('')}</p:sldIdLst></p:presentation>`;
}

test('PowerPoint: reordered slides follow the manifest and use their displayed slide numbers', async () => {
  const r = await extractDocumentText(zip('reordered.pptx', {
    'ppt/presentation.xml': presentation(['intro', 'account', 'activate']),
    'ppt/_rels/presentation.xml.rels': `<Relationships>
      <Relationship Id="account" Type="${SLIDE_REL}" Target="slides/slide1.xml"/>
      <Relationship Id="activate" Type="${SLIDE_REL}" Target="slides/slide10.xml"/>
      <Relationship Id="intro" Type="${SLIDE_REL}" Target="slides/slide2.xml"/></Relationships>`,
    'ppt/slides/slide1.xml': slideXml('Create an account'),
    'ppt/slides/slide2.xml': slideXml('Choose a plan'),
    'ppt/slides/slide10.xml': slideXml('Pay and activate'),
    'ppt/slides/slide3.xml': slideXml('Unused slide must not be included')
  }));
  assert.equal(r.kind, 'text');
  assert.equal(r.text, 'Slide 1\nChoose a plan\n\nSlide 2\nCreate an account\n\nSlide 3\nPay and activate');
});

test('PowerPoint: relationship targets resolve as package paths and blank slides keep their position', async () => {
  const r = await extractDocumentText(zip('slide-paths.pptx', {
    'ppt/presentation.xml': presentation(['blank', 'second', 'third']),
    'ppt/_rels/presentation.xml.rels': `<Relationships>
      <Relationship Id="blank" Type="${SLIDE_REL}" Target="slides/slide9.xml"/>
      <Relationship Id="second" Type="${SLIDE_REL}" Target="/ppt/slides/slide7.xml"/>
      <Relationship Id="third" Type="${SLIDE_REL}" Target="slides/../slides/step&amp;summary.xml"/></Relationships>`,
    'ppt/slides/slide9.xml': `<p:sld ${A}/>`,
    'ppt/slides/slide7.xml': slideXml('Second slide'),
    'ppt/slides/step&summary.xml': slideXml('Third slide')
  }));
  assert.equal(r.kind, 'text');
  assert.equal(r.text, 'Slide 2\nSecond slide\n\nSlide 3\nThird slide');
});

test('PowerPoint: a slide listed 20,000 times is extracted only once', async () => {
  const text = 'Repeated slide content. '.repeat(50).trim();
  const r = await extractDocumentText(zip('repeated-slide.pptx', {
    'ppt/presentation.xml': presentation(Array(20000).fill('first')),
    'ppt/_rels/presentation.xml.rels': `<Relationships>
      <Relationship Id="first" Type="${SLIDE_REL}" Target="slides/slide1.xml"/></Relationships>`,
    'ppt/slides/slide1.xml': slideXml(text)
  }));
  assert.equal(r.kind, 'text');
  assert.equal(r.text.length, `Slide 1\n${text}`.length, 'repeated references must not amplify the output');
  assert.equal(r.text, `Slide 1\n${text}`);
});

test('PowerPoint: duplicate slide parts keep their first position even through different relationships', async () => {
  const r = await extractDocumentText(zip('duplicate-targets.pptx', {
    'ppt/presentation.xml': presentation(['blank', 'first', 'alias', 'blank', 'last']),
    'ppt/_rels/presentation.xml.rels': `<Relationships>
      <Relationship Id="blank" Type="${SLIDE_REL}" Target="slides/slide9.xml"/>
      <Relationship Id="first" Type="${SLIDE_REL}" Target="slides/slide1.xml"/>
      <Relationship Id="alias" Type="${SLIDE_REL}" Target="/ppt/slides/../slides/slide1.xml"/>
      <Relationship Id="last" Type="${SLIDE_REL}" Target="slides/slide2.xml"/></Relationships>`,
    'ppt/slides/slide9.xml': `<p:sld ${A}/>`,
    'ppt/slides/slide1.xml': slideXml('Read once'),
    'ppt/slides/slide2.xml': slideXml('Last slide')
  }));
  assert.equal(r.kind, 'text');
  assert.equal(r.text, 'Slide 2\nRead once\n\nSlide 5\nLast slide');
});

test('PowerPoint: a broken slide reference is refused rather than guessed from filenames', async () => {
  for (const rels of [
    '<Relationships/>',
    `<Relationships><Relationship Id="first" Type="${SLIDE_REL}" Target="slides/missing.xml"/></Relationships>`,
    `<Relationships><Relationship Id="first" Type="${SLIDE_REL}" Target="slides/slide1.xml" TargetMode="External"/></Relationships>`
  ]) {
    const r = await extractDocumentText(zip('broken-slides.pptx', {
      'ppt/presentation.xml': presentation(['first']),
      'ppt/_rels/presentation.xml.rels': rels,
      'ppt/slides/slide1.xml': slideXml('Do not guess this is the first slide')
    }));
    assert.equal(r.kind, 'unreadable');
    assert.match(r.reason, /damaged or missing parts/);
  }
});

test('PowerPoint: a deck of pictures is refused with a reason, not stored empty', async () => {
  const r = await extractDocumentText(zip('photos.pptx', { 'ppt/slides/slide1.xml': `<p:sld ${A}/>` }));
  assert.equal(r.kind, 'unreadable');
  assert.match(r.reason, /slides are probably images/);
});

// ─── Excel ───────────────────────────────────────────────────────────────────

function xlsx(name) {
  const S = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
  return zip(name, {
    'xl/workbook.xml': `<workbook ${S} xmlns:r="r"><sheets>
      <sheet name="Prices &amp; Costs" sheetId="1" r:id="rId1"/>
      <sheet name="Suppliers" sheetId="2" r:id="rId2"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<Relationships>
      <Relationship Id="rId1" Type="worksheet" Target="worksheets/sheet1.xml"/>
      <Relationship Id="rId2" Type="worksheet" Target="/xl/worksheets/sheet2.xml"/></Relationships>`,
    'xl/sharedStrings.xml': `<sst ${S}><si><t>Item</t></si><si><t>Price</t></si>
      <si><r><t>Pho </t></r><r><t>Bo</t></r></si><si><t>Spring rolls</t></si></sst>`,
    'xl/worksheets/sheet1.xml': `<worksheet ${S}><cols><col min="1" max="3"/></cols><sheetData>
      <row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row>
      <row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2"><v>14.5</v></c></row>
      <row r="3"><c r="A3" t="s"><v>3</v></c><c r="C3" t="b"><v>1</v></c></row>
      <row r="4"><c r="A4" s="1"/></row></sheetData></worksheet>`,
    'xl/worksheets/sheet2.xml': `<worksheet ${S}><sheetData>
      <row r="1"><c r="A1" t="inlineStr"><is><t>Saigon Produce</t></is></c><c r="B1" t="str"><f>A1</f><v>weekly</v></c></row>
      </sheetData></worksheet>`
  });
}

test('Excel: every sheet by name, columns kept aligned, all cell kinds read', async () => {
  const r = await extractDocumentText(xlsx('prices.xlsx'));
  assert.equal(r.kind, 'text');
  assert.equal(r.modality, 'sheet');
  assert.equal(
    r.text,
    'Sheet: Prices & Costs\nItem\tPrice\nPho Bo\t14.5\nSpring rolls\t\tTRUE\n\n' +
    'Sheet: Suppliers\nSaigon Produce\tweekly'
  );
});

test('Excel: a workbook whose tags carry a namespace prefix (Open XML SDK, ClosedXML) is read like one from Excel', async () => {
  // Excel writes SpreadsheetML as the default namespace (<row>). Microsoft's
  // Open XML SDK and ClosedXML, behind many business systems' exports, write
  // the same elements with a prefix (<x:row>). Both are valid Office Open XML.
  const S = 'xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
  const r = await extractDocumentText(zip('clients.xlsx', {
    'xl/workbook.xml': `<x:workbook ${S} xmlns:r="r"><x:sheets>
      <x:sheet name="Clients" sheetId="1" r:id="R1" /></x:sheets></x:workbook>`,
    'xl/_rels/workbook.xml.rels': `<Relationships>
      <Relationship Type="worksheet" Target="/xl/worksheets/sheet1.xml" Id="R1" /></Relationships>`,
    'xl/sharedStrings.xml': `<x:sst ${S}><x:si><x:t>Client</x:t></x:si><x:si><x:t xml:space="preserve">Phone</x:t></x:si></x:sst>`,
    'xl/worksheets/sheet1.xml': `<x:worksheet ${S}><x:sheetData>
      <x:row r="1"><x:c r="A1" t="s"><x:v>0</x:v></x:c><x:c r="C1" t="s"><x:v>1</x:v></x:c></x:row>
      <x:row r="2"><x:c r="A2" t="inlineStr"><x:is><x:t>Northside Bakery</x:t></x:is></x:c><x:c r="B2" s="1" /><x:c r="C2"><x:v>5550142</x:v></x:c></x:row>
      </x:sheetData></x:worksheet>`
  }));
  assert.equal(r.kind, 'text');
  assert.equal(r.text, 'Sheet: Clients\nClient\t\tPhone\nNorthside Bakery\t\t5550142');
});

test('Excel: a line break or tab inside a cell stays in its cell, so the row and its columns hold', async () => {
  // Value: protects=a CRM's multi line notes keep their row; fails_when=a raw break starts a new row and shifts later cells a column; why_new=pre-landing review 2026-12-01; seam=none
  const S = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
  const r = await extractDocumentText(zip('crm.xlsx', {
    'xl/workbook.xml': `<workbook ${S} xmlns:r="r"><sheets><sheet name="CRM" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Type="worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
    'xl/sharedStrings.xml': `<sst ${S}><si><t>Client</t></si><si><t>Notes</t></si><si><t>Stage</t></si><si><t xml:space="preserve">Called Monday\nFollow up&#13;&#10;Friday</t></si></sst>`,
    'xl/worksheets/sheet1.xml': `<worksheet ${S}><sheetData>
      <row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c></row>
      <row r="2"><c r="A2" t="inlineStr"><is><t>Rosie	Wheeler</t></is></c><c r="B2" t="s"><v>3</v></c><c r="C2" t="inlineStr"><is><t>Client</t></is></c></row>
      </sheetData></worksheet>`
  }));
  assert.equal(r.text, 'Sheet: CRM\nClient\tNotes\tStage\nRosie Wheeler\tCalled Monday\u2028Follow up\u2028Friday\tClient');
});

// ─── PDF ─────────────────────────────────────────────────────────────────────

test('PDF: text is read with the bundled reader — no pdftotext needed', async () => {
  const r = await extractDocumentText(pdf('contract.pdf', 'BT /F1 12 Tf 72 720 Td (Catering deposit is 50 percent.) Tj ET'));
  assert.equal(r.kind, 'text');
  assert.equal(r.text, 'Catering deposit is 50 percent.');
  assert.equal(r.extractor, 'pdfjs@1');
});

test('PDF: pages are read in order, and a very long one only up to the page limit', async () => {
  // Value: protects=a huge PDF is read up to MAX_PDF_PAGES with a note, never every page at once; fails_when=readPdf reads past the limit or drops the note; why_new=TODOS "Parse documents off the main thread" (page limit); seam=none
  const short = await extractDocumentText(pdfPages('menu.pdf', ['Soup', 'Salad']));
  assert.equal(short.text, 'Page 1\nSoup\n\nPage 2\nSalad');
  const lines = Array.from({ length: MAX_PDF_PAGES + 1 }, (_, i) => `Line ${i + 1}`);
  const long = await extractDocumentText(pdfPages('manual.pdf', lines));
  assert.equal(long.kind, 'text');
  assert.match(long.text, new RegExp(`Page ${MAX_PDF_PAGES}\\nLine ${MAX_PDF_PAGES}\\n`));
  assert.doesNotMatch(long.text, new RegExp(`Line ${MAX_PDF_PAGES + 1}`));
  assert.match(long.text, new RegExp(`\\[Only the first ${MAX_PDF_PAGES} pages of this PDF were read\\.\\]$`));
});

test('PDF: a scan with no text layer is refused with a reason an owner understands', async () => {
  const r = await extractDocumentText(pdf('scan.pdf', '0 0 1 rg 72 72 200 200 re f'));
  assert.equal(r.kind, 'unreadable');
  // On a Mac the pages are OCR'd first (F7); a blank shape still has nothing to read.
  assert.match(r.reason, /scan or a photo/);
});

// ─── Older formats and refusals ──────────────────────────────────────────────

test('RTF: read through macOS\'s built-in converter', { skip: process.platform !== 'darwin' }, async () => {
  const r = await extractDocumentText(write('menu.rtf', '{\\rtf1\\ansi Weekend brunch from 10am.}'));
  assert.equal(r.kind, 'text');
  assert.equal(r.text, 'Weekend brunch from 10am.');
  assert.equal(r.extractor, 'textutil@1');
});

test('Apple Pages / Numbers / Keynote are refused with how to export them', async () => {
  for (const [ext, hint] of [['pages', /Word or PDF/], ['numbers', /Excel/], ['key', /PowerPoint or PDF/]]) {
    const r = await extractDocumentText(write(`x.${ext}`, 'PK\u0003\u0004'));
    assert.equal(r.kind, 'unreadable', ext);
    assert.match(r.reason, hint, ext);
  }
});

test('a password-protected (not-a-zip) Office file is refused, not indexed as bytes', async () => {
  // An encrypted .docx is an OLE compound file, not a zip. This is its magic number.
  const r = await extractDocumentText(write('locked.docx', Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0])));
  assert.equal(r.kind, 'unreadable');
  assert.match(r.reason, /protected by a password or damaged/);
});

// A zip bomb lies in its central directory: each entry declares a size under
// the per entry guard, and together they inflate far past what the main process
// can hold. The guards read only the declared sizes, so patching them is enough
// and no test has to build hundreds of MB. Patches each central directory
// record whose name passes `only`.
const declareSizes = (p, size, only = () => true) => {
  const buf = fs.readFileSync(p);
  for (let i = 0; i + 46 <= buf.length; i++) {
    if (buf.readUInt32LE(i) !== 0x02014b50) continue;
    const name = buf.toString('utf8', i + 46, i + 46 + buf.readUInt16LE(i + 28));
    if (only(name)) buf.writeUInt32LE(size, i + 24);
  }
  fs.writeFileSync(p, buf);
  return p;
};

test('an Office file whose entries add up past the total guard is refused before any is inflated', async () => {
  // Each entry is under the per entry guard, so only the total catches it.
  const parts = {};
  for (let i = 0; i < 5; i++) parts[`word/header${i}.xml`] = '<x/>';
  const p = declareSizes(docx('bomb.docx', [para(run('Hello'))], parts), 45 * 1024 * 1024, (n) => n.startsWith('word/header'));
  const r = await extractDocumentText(p);
  assert.equal(r.kind, 'unreadable');
  assert.match(r.reason, /holds more than the app can read/);
});

test('an Office file with too many entries is refused', async () => {
  const files = { 'word/document.xml': `<w:document ${W}><w:body>${para(run('Hello'))}</w:body></w:document>` };
  for (let i = 0; i < 5000; i++) files[`word/header${i}.xml`] = '';
  const r = await extractDocumentText(zip('crowded.docx', files));
  assert.equal(r.kind, 'unreadable');
  assert.match(r.reason, /holds more than the app can read/);
});

test('large media inside an Office file does not count toward the total guard', async () => {
  // Images are never inflated, so a photo heavy document still reads.
  const photos = {};
  for (let i = 0; i < 5; i++) photos[`word/media/image${i}.png`] = 'png';
  const p = declareSizes(docx('photos.docx', [para(run('Menu for spring'))], photos), 45 * 1024 * 1024, (n) => n.startsWith('word/media/'));
  const r = await extractDocumentText(p);
  assert.equal(r.kind, 'text');
  assert.equal(r.text, 'Menu for spring');
});

test('an unknown binary file is refused rather than read as text', async () => {
  const r = await extractDocumentText(write('thing.bin', Buffer.from([1, 2, 0, 3, 4])));
  assert.equal(r.kind, 'unreadable');
});

test('plain text, markdown and CSV are left to the store, which already reads them', async () => {
  for (const f of ['notes.md', 'notes.txt', 'list.csv']) {
    assert.equal((await extractDocumentText(write(f, 'hello, world\n'))).kind, 'passthrough', f);
  }
});

test('Excel\'s "Unicode Text" (UTF-16 with a byte order mark) is read as text, not refused as binary', async () => {
  // Value: protects=a UTF-16 export from Excel or Notepad is searchable; fails_when=the NUL bytes of UTF-16 trip the binary check again; why_new=Windows exports were refused as "isn't a document"; seam=none
  const rows = 'Item\tPrice\r\nCroissant\t2.50\r\nCrème brûlée\t4.00\r\n';
  const le = await extractDocumentText(write('price-list.txt', Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(rows, 'utf16le')])));
  assert.equal(le.kind, 'text');
  assert.equal(le.text, rows);
  assert.equal(le.extractor, 'text-utf-16le@1');
  assert.equal(le.modality, kg.detectModality('price-list.txt'));
  assert.equal(le.mime, 'text/plain');

  const be = await extractDocumentText(write('price-list-be.tsv', Buffer.concat([Buffer.from([0xfe, 0xff]), Buffer.from(rows, 'utf16le').swap16()])));
  assert.equal(be.kind, 'text');
  assert.equal(be.text, rows);
  assert.equal(be.modality, 'sheet');
  assert.equal(be.mime, 'text/tab-separated-values');

  const empty = await extractDocumentText(write('blank.txt', Buffer.from([0xff, 0xfe])));
  assert.equal(empty.kind, 'unreadable', 'a byte order mark and nothing else has no text to store');
});

test('a UTF-8 byte order mark is not kept at the front of the text or the title', async () => {
  // Value: protects=a Notepad-saved UTF-8 file is indexed and titled without U+FEFF; fails_when=the BOM file is passed through raw; why_new=the mark sat in text.md and the first CSV header; seam=none
  const src = write('suppliers-bom.csv', Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('Name,City\nJosé Müller,Köln\n')]));
  const ex = await extractDocumentText(src);
  assert.equal(ex.kind, 'text');
  assert.equal(ex.text, 'Name,City\nJosé Müller,Köln\n');

  const root = path.join(tmp, 'kg-bom');
  const { docId, meta } = kg.ingest(root, { srcPath: src, text: ex.text, modality: ex.modality, extractor: ex.extractor, mime: ex.mime });
  assert.equal(meta.title, 'Name,City');
  assert.equal(meta.modality, 'sheet');
  assert.equal(meta.mime, 'text/csv');
  assert.ok(!kg.getDoc(root, docId).text.startsWith('﻿'));
});

test('end to end: a Windows-1252 CSV from Excel is decoded, and its accented names are searchable', async () => {
  // Value: protects=an Excel "CSV (Comma delimited)" export keeps its accents in the store; fails_when=a non-UTF-8 file is read as UTF-8 and every accent becomes U+FFFD; why_new=search for José or Köln found nothing; seam=none
  const src = write('suppliers.csv', Buffer.from('Name,City\r\nJos\xe9 M\xfcller,K\xf6ln\r\nCaf\xe9 \x93Ren\xe9e\x94,S\xe3o Paulo \x80\r\n', 'latin1'));
  const ex = await extractDocumentText(src);
  assert.equal(ex.kind, 'text');
  assert.equal(ex.text, 'Name,City\r\nJosé Müller,Köln\r\nCafé “Renée”,São Paulo €\r\n');
  assert.equal(ex.extractor, 'text-windows-1252@1');

  const root = path.join(tmp, 'kg-1252');
  const { docId, meta } = kg.ingest(root, { srcPath: src, text: ex.text, modality: ex.modality, extractor: ex.extractor, mime: ex.mime });
  for (const q of ['José', 'Köln', 'São Paulo']) {
    const hits = kg.search(root, q);
    assert.equal(hits.length, 1, q);
    assert.equal(hits[0].docId, docId);
  }
  assert.equal(meta.modality, 'sheet');
  assert.equal(meta.mime, 'text/csv');
  assert.ok(!kg.getDoc(root, docId).text.includes('�'));
});

test('a UTF-8 file with accents is still left to the store, byte for byte', async () => {
  // Value: protects=valid UTF-8 is never re-decoded as Windows-1252; fails_when=the fallback runs on files that were already UTF-8; why_new=the new decoder sits in front of every text file; seam=none
  const src = write('cities.csv', 'Name,City\nJosé Müller,Köln\n東京,大阪\n');
  assert.equal((await extractDocumentText(src)).kind, 'passthrough');
});

test('a missing file gets a plain reason, not a stack trace', async () => {
  const r = await extractDocumentText(path.join(tmp, 'gone.docx'));
  assert.equal(r.kind, 'unreadable');
  assert.match(r.reason, /moved or deleted/);
});

// ─── End to end: what an agent's search actually finds ───────────────────────

test('end to end: a Word document is searchable after ingest, and the original is kept', async () => {
  const root = path.join(tmp, 'kg');
  const src = docx('returns.docx', [para(run('Our return policy: refunds within 30 days with a receipt.'))]);
  const ex = await extractDocumentText(src);
  const { docId, meta } = kg.ingest(root, { srcPath: src, text: ex.text, modality: ex.modality, extractor: ex.extractor, mime: ex.mime });

  const hits = kg.search(root, 'refunds receipt', { limit: 3 });
  assert.equal(hits.length, 1, 'the words inside the Word file must be findable');
  assert.equal(hits[0].docId, docId);
  assert.equal(meta.extractor, 'docx-xml@1', 'the store records how the text was produced');
  assert.equal(meta.modality, 'doc');
  assert.ok(fs.existsSync(path.join(root, 'docs', docId, 'original.docx')), 'the original is kept alongside');
});

// ─── OCR for scans and photos (F7), macOS only ───────────────────────────────
// Fixtures are real images with text drawn into them by AppKit, then read back
// by the Mac's own OCR — the same path an owner's scanned receipt takes.

const { execFileSync } = require('node:child_process');
const onMac = process.platform === 'darwin';

function drawTextPng(name, text) {
  const out = path.join(tmp, name);
  const script = `
ObjC.import('AppKit');
function run(argv) {
  const out = argv[0], text = argv[1];
  const w = 1000, h = 220;
  const img = $.NSImage.alloc.initWithSize($.NSMakeSize(w, h));
  img.lockFocus;
  $.NSColor.whiteColor.setFill; $.NSRectFill($.NSMakeRect(0, 0, w, h));
  const attrs = $.NSDictionary.dictionaryWithObjectForKey($.NSFont.systemFontOfSize(44), $.NSFontAttributeName);
  $(text).drawAtPointWithAttributes($.NSMakePoint(30, 90), attrs);
  img.unlockFocus;
  const rep = $.NSBitmapImageRep.imageRepWithData(img.TIFFRepresentation);
  return rep.representationUsingTypeProperties($.NSBitmapImageFileTypePNG, $()).writeToFileAtomically(out, true) ? 'ok' : 'fail';
}`;
  const res = execFileSync('/usr/bin/osascript', ['-l', 'JavaScript', '-', out, text], { input: script, encoding: 'utf8' }).trim();
  assert.equal(res, 'ok', 'fixture image written');
  return out;
}

function imagesToPdf(name, pngs) {
  const out = path.join(tmp, name);
  const script = `
ObjC.import('PDFKit'); ObjC.import('AppKit');
function run(argv) {
  const doc = $.PDFDocument.alloc.init;
  for (let i = 1; i < argv.length; i++) {
    doc.insertPageAtIndex($.PDFPage.alloc.initWithImage($.NSImage.alloc.initWithContentsOfFile(argv[i])), doc.pageCount);
  }
  return doc.writeToFile(argv[0]) ? 'ok' : 'fail';
}`;
  assert.equal(execFileSync('/usr/bin/osascript', ['-l', 'JavaScript', '-', out, ...pngs], { input: script, encoding: 'utf8' }).trim(), 'ok');
  return out;
}

test('a photo of a sign or receipt: its words become searchable text', { skip: !onMac }, async () => {
  const r = await extractDocumentText(drawTextPng('receipt.png', 'Catering deposit is 50 percent'));
  assert.equal(r.kind, 'text');
  assert.equal(r.extractor, 'vision-ocr@1');
  assert.match(r.text, /Catering deposit is 50 percent/);
});

test('a photo with no writing is still stored, not refused', { skip: !onMac }, async () => {
  const r = await extractDocumentText(drawTextPng('blank.png', ''));
  assert.equal(r.kind, 'passthrough', 'kg-core keeps the file and indexes its name');
});

test('a scanned PDF (pages are pictures, no text layer) is read page by page', { skip: !onMac }, async () => {
  const scan = imagesToPdf('signed-contract.pdf', [
    drawTextPng('p1.png', 'Deposit due 7 days before the event'),
    drawTextPng('p2.png', 'We deliver within 15 miles')
  ]);
  const r = await extractDocumentText(scan);
  assert.equal(r.kind, 'text');
  assert.equal(r.extractor, 'vision-ocr@1', 'read by OCR, not a text layer');
  assert.match(r.text, /^Page 1\n.*Deposit due 7 days before the event/s);
  assert.match(r.text, /Page 2\n.*We deliver within 15 miles/s);
});

test('end to end: a scanned document is findable after ingest', { skip: !onMac }, async () => {
  const root = path.join(tmp, 'kg-ocr');
  const src = imagesToPdf('scan.pdf', [drawTextPng('s.png', 'Health inspection passed in March')]);
  const ex = await extractDocumentText(src);
  const { docId } = kg.ingest(root, { srcPath: src, text: ex.text, modality: ex.modality, extractor: ex.extractor, mime: ex.mime });
  const hits = kg.search(root, 'health inspection', { limit: 3 });
  assert.equal(hits.length, 1);
  assert.equal(hits[0].docId, docId);
});
