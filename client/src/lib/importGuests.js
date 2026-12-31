import * as XLSX from "xlsx";
import mammoth from "mammoth";
import * as pdfjsLib from "pdfjs-dist";

// Use CDN worker matching installed pdfjs-dist version so Vite bundling stays fast
pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.mjs`;

export function parseTextLinesToFamilies(text) {
  const lines = String(text || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const families = [];
  let current = null;

  for (const raw of lines) {
    // Strip leading numbering like "1. " or "- " or "• "
    const clean = raw.replace(/^(\d+[.)]\s*|[-•*]\s+)/, "").trim();
    if (!clean) continue;

    // Detect family heading e.g. "KOSIA FAMILY", "KOSIA FAMILY (Table 5)", "Family: Kosia"
    const tableMatch = clean.match(/\btable\s*[:#-]?\s*([a-z0-9-]+)/i);
    const isHeading =
      /\b(family|household)\b/i.test(clean) ||
      /^family\s*:/i.test(clean) ||
      (clean === clean.toUpperCase() && clean.length >= 4 && !/^\d+$/.test(clean));

    if (isHeading) {
      const famName = clean
        .replace(/^family\s*:\s*/i, "")
        .replace(/\(?\s*table\s*[:#-]?\s*[a-z0-9-]+\s*\)?/i, "")
        .trim();
      current = {
        familyName: famName || clean,
        tableNumber: tableMatch ? tableMatch[1] : "",
        members: [],
      };
      families.push(current);
      continue;
    }

    if (!current) {
      current = { familyName: "Imported Guests", tableNumber: "", members: [] };
      families.push(current);
    }

    // Support "John Kosia & Mary Kosia" or "John Kosia / Mary Kosia" on one line
    const parts = clean.split(/\s*(?:&|\/|\band\b)\s*/i).map((p) => p.trim()).filter(Boolean);
    for (const p of parts) {
      if (p.length <= 120) current.members.push(p);
    }
  }

  return families.filter((f) => f.members.length > 0);
}

function parseSpreadsheetRows(rows) {
  const map = new Map();

  for (const row of rows) {
    const entries = Object.entries(row).map(([k, v]) => [k.toLowerCase().trim(), String(v ?? "").trim()]);
    const get = (patterns) => {
      const hit = entries.find(([k]) => patterns.some((p) => k.includes(p)));
      return hit ? hit[1] : "";
    };

    const rawFamily = get(["family", "household", "group"]);
    const rawMember = get(["member", "guest", "full_name", "fullname", "name"]);
    const rawPartner = get(["partner", "spouse"]);
    const rawTable = get(["table"]);

    const memberNames = [];
    if (rawMember) memberNames.push(rawMember);
    if (rawPartner) memberNames.push(rawPartner);

    if (!rawFamily && !memberNames.length) continue;

    const familyName = rawFamily || (memberNames[0] ? `${memberNames[0]} Family` : "Imported Family");
    const key = familyName.toLowerCase();

    if (!map.has(key)) {
      map.set(key, { familyName, tableNumber: rawTable, members: [] });
    }
    const fam = map.get(key);
    if (rawTable && !fam.tableNumber) fam.tableNumber = rawTable;
    for (const m of memberNames) {
      if (m && !fam.members.includes(m)) fam.members.push(m);
    }
  }

  return Array.from(map.values()).filter((f) => f.members.length > 0);
}

/**
 * Parses .xlsx, .xls, .csv, .docx, or .pdf into [{ familyName, tableNumber, members }].
 */
export async function parseGuestFile(file) {
  const name = (file?.name || "").toLowerCase();

  if (name.endsWith(".xlsx") || name.endsWith(".xls") || name.endsWith(".csv")) {
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, { type: "array" });
    const firstSheet = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json(firstSheet, { defval: "" });
    return parseSpreadsheetRows(rows);
  }

  if (name.endsWith(".docx")) {
    const buf = await file.arrayBuffer();
    const { value: text } = await mammoth.extractRawText({ arrayBuffer: buf });
    return parseTextLinesToFamilies(text);
  }

  if (name.endsWith(".pdf")) {
    const buf = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: buf }).promise;
    let fullText = "";
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      const pageText = content.items.map((it) => it.str).join("\n");
      fullText += `\n${pageText}`;
    }
    return parseTextLinesToFamilies(fullText);
  }

  throw new Error("Unsupported file type. Please upload an Excel (.xlsx, .xls, .csv), Word (.docx), or PDF (.pdf) file.");
}
