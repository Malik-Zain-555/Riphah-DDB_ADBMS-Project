// Shared helpers for the Word reports (docx-js). Style follows our Deliverable 1 document:
// simple cover, numbered headings, plain bordered tables, Calibri body.
const fs = require("fs");
const path = require("path");
const {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, ImageRun, AlignmentType,
  WidthType, BorderStyle, ShadingType, LevelFormat, PageBreak, Footer, PageNumber, HeadingLevel,
} = require("docx");

const ROOT = path.join(__dirname, "..", "..");
const FONT = "Calibri";
const MONO = "Consolas";
const NAVY = "14325C";
const CONTENT_W = 9026; // A4 width 11906 - 2 x 1440 margins

function runs(text, base = {}) {
  // **bold**, `code`, _italic_
  const out = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let last = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(new TextRun({ text: text.slice(last, m.index), font: FONT, ...base }));
    const t = m[0];
    if (t.startsWith("**")) out.push(new TextRun({ text: t.slice(2, -2), bold: true, font: FONT, ...base }));
    else if (t.startsWith("`")) out.push(new TextRun({ text: t.slice(1, -1), font: MONO, size: 19, ...base }));
    else out.push(new TextRun({ text: t.slice(1, -1), italics: true, font: FONT, ...base }));
    last = m.index + t.length;
  }
  if (last < text.length) out.push(new TextRun({ text: text.slice(last), font: FONT, ...base }));
  return out;
}

const P = (text, opts = {}) => new Paragraph({ children: runs(text, opts.run || {}),
  spacing: { after: opts.after ?? 100, line: 264 }, alignment: opts.align, keepNext: opts.keepNext });
const H1 = (t) => new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun({ text: t })] });
const H2 = (t) => new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun({ text: t })] });
const B = (t, level = 0) => new Paragraph({ numbering: { reference: "bul", level }, children: runs(t),
  spacing: { after: 50, line: 259 } });
const N = (t) => new Paragraph({ numbering: { reference: "num", level: 0 }, children: runs(t),
  spacing: { after: 50, line: 259 } });
const PB = () => new Paragraph({ children: [new PageBreak()] });
const CAP = (t) => new Paragraph({ children: runs(t, { size: 18, italics: true, color: "444444" }),
  spacing: { before: 40, after: 140 } });

const border = { style: BorderStyle.SINGLE, size: 4, color: "000000" };
const borders = { top: border, bottom: border, left: border, right: border };

function cell(text, w, { head = false, bold = false, fill, align, size = 19 } = {}) {
  const parts = String(text).split("\n");
  return new TableCell({
    borders, width: { size: w, type: WidthType.DXA },
    shading: head ? { fill: "E7ECF3", type: ShadingType.CLEAR, color: "auto" }
      : fill ? { fill, type: ShadingType.CLEAR, color: "auto" } : undefined,
    margins: { top: 50, bottom: 50, left: 90, right: 90 },
    children: parts.map((t) => new Paragraph({ alignment: align, spacing: { after: 0 },
      children: runs(t, { size, bold: head || bold }) })),
  });
}

function TABLE(headers, rows, widths, opts = {}) {
  const total = widths.reduce((a, b) => a + b, 0);
  const al = opts.align || [];
  return new Table({
    width: { size: total, type: WidthType.DXA }, columnWidths: widths,
    rows: [
      new TableRow({ tableHeader: true, children: headers.map((h, i) => cell(h, widths[i], { head: true, align: al[i] })) }),
      ...rows.map((r, ri) => new TableRow({ cantSplit: true, children: r.map((c, i) => cell(c, widths[i],
        { align: al[i], fill: (opts.fills && opts.fills[ri] && opts.fills[ri][i]) || undefined,
          bold: opts.boldFirst && i === 0 })) })),
    ],
  });
}

function IMG(file, widthIn) {
  const p = path.join(ROOT, file);
  const buf = fs.readFileSync(p);
  const { w, h } = pngSize(buf);
  const wpx = widthIn * 96;
  return new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 60, after: 40 }, keepNext: true,
    children: [new ImageRun({ type: "png", data: buf, transformation: { width: wpx, height: wpx * h / w },
      altText: { title: path.basename(file), description: path.basename(file), name: path.basename(file) } })] });
}

function pngSize(buf) {
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
}

function cover(title, subtitle) {
  const logo = fs.readFileSync(path.join(ROOT, "docs/assets/riphah_logo.png"));
  const c = (t, o = {}) => new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: o.after ?? 120 },
    children: Array.isArray(t) ? t : [new TextRun({ text: t, font: FONT, size: o.size ?? 26, bold: o.bold, color: o.color })] });
  return [
    c("", { after: 1400 }),
    c(title, { size: 56, bold: true, after: 160 }),
    c(subtitle, { size: 26, color: "444444", after: 500 }),
    c("Zain Ali — SAP: 57113"),
    c("Ehtisham Hussain — SAP: 56305", { after: 300 }),
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 400 },
      children: [new ImageRun({ type: "png", data: logo, transformation: { width: 170, height: 170 },
        altText: { title: "Riphah logo", description: "Riphah International University logo", name: "logo" } })] }),
    c([new TextRun({ text: "Course: ", bold: true, font: FONT, size: 30 }),
       new TextRun({ text: "Advanced Database Systems", italics: true, font: FONT, size: 30 })]),
    c([new TextRun({ text: "Instructor: ", bold: true, font: FONT, size: 30 }),
       new TextRun({ text: "Mr Abdul Mateen", italics: true, font: FONT, size: 30 })]),
    PB(),
  ];
}

function doc(children, footerText) {
  return new Document({
    creator: "Zain Ali, Ehtisham Hussain",
    styles: {
      default: { document: { run: { font: FONT, size: 22 } } },
      paragraphStyles: [
        { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true,
          run: { font: FONT, size: 26, bold: true, color: "000000" },
          paragraph: { spacing: { before: 220, after: 100 }, keepNext: true, outlineLevel: 0 } },
        { id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true,
          run: { font: FONT, size: 23, bold: true, color: "000000" },
          paragraph: { spacing: { before: 160, after: 80 }, keepNext: true, outlineLevel: 1 } },
      ],
    },
    numbering: { config: [
      { reference: "bul", levels: [{ level: 0, format: LevelFormat.BULLET, text: "•", alignment: AlignmentType.LEFT,
        style: { paragraph: { indent: { left: 540, hanging: 270 } } } },
        { level: 1, format: LevelFormat.BULLET, text: "–", alignment: AlignmentType.LEFT,
        style: { paragraph: { indent: { left: 1000, hanging: 270 } } } }] },
      { reference: "num", levels: [{ level: 0, format: LevelFormat.DECIMAL, text: "%1.", alignment: AlignmentType.LEFT,
        style: { paragraph: { indent: { left: 540, hanging: 300 } } } }] },
    ] },
    sections: [{
      properties: { page: { size: { width: 11906, height: 16838 },
        margin: { top: 1300, bottom: 1300, left: 1440, right: 1440 } }, titlePage: true },
      footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.RIGHT,
        children: [new TextRun({ text: footerText + "   ", size: 16, color: "666666", font: FONT }),
          new TextRun({ children: [PageNumber.CURRENT], size: 16, color: "666666", font: FONT })] })] }),
        first: new Footer({ children: [new Paragraph("")] }) },
      children,
    }],
  });
}

async function save(d, file) {
  const buf = await Packer.toBuffer(d);
  fs.writeFileSync(path.join(ROOT, file), buf);
  console.log("wrote", file);
}

function csv(file) {
  const [h, ...rows] = fs.readFileSync(path.join(ROOT, file), "utf8").trim().split(/\r?\n/);
  const keys = h.split(",");
  return rows.map((r) => Object.fromEntries(r.split(",").map((v, i) => [keys[i], v])));
}
const json = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, f), "utf8"));
const glob1 = (dir, re) => { const f = fs.readdirSync(path.join(ROOT, dir)).filter((x) => re.test(x)).sort(); return path.join(dir, f[f.length - 1]); };
const fmt = (n, d = 0) => Number(n).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });

module.exports = { P, H1, H2, B, N, PB, CAP, TABLE, IMG, cover, doc, save, csv, json, glob1, fmt, CONTENT_W, runs };
