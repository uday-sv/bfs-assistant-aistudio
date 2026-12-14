import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  getDocument,
  PasswordResponses,
} from 'pdfjs-dist/legacy/build/pdf.mjs';
import {
  parsePdfLinesToStatement,
  StatementLedger,
  StatementParseError,
  type PdfExtractedLine,
  type PositionedTextItem,
} from '../lib/statement.ts';

const MAX_PDF_PAGES = 60;
const Y_ROW_TOLERANCE = 3.8;
const PDFJS_ROOT = path.resolve(process.cwd(), 'node_modules/pdfjs-dist');
const CMAP_URL = `${pathToFileURL(path.join(PDFJS_ROOT, 'cmaps')).href}/`;
const STANDARD_FONT_URL = `${pathToFileURL(path.join(PDFJS_ROOT, 'standard_fonts')).href}/`;

export function hasPdfMagicBytes(buffer: Buffer): boolean {
  if (buffer.length < 5) return false;
  return buffer.subarray(0, 5).toString('ascii') === '%PDF-';
}

export async function parsePdfStatementBuffer(
  buffer: Buffer,
  fileName: string,
  password?: string,
): Promise<StatementLedger> {
  if (buffer.length === 0) {
    throw new StatementParseError('empty_file', 'The uploaded PDF file is empty.');
  }
  if (!hasPdfMagicBytes(buffer)) {
    throw new StatementParseError(
      'invalid_format',
      'This file does not appear to be a valid PDF document.',
    );
  }

  const hasPassword = typeof password === 'string' && password.length > 0;
  const data = new Uint8Array(buffer);
  const loadingTask = getDocument({
    data,
    ...(hasPassword ? { password } : {}),
    cMapUrl: CMAP_URL,
    cMapPacked: true,
    standardFontDataUrl: STANDARD_FONT_URL,
    useSystemFonts: true,
    disableFontFace: true,
    stopAtErrors: false,
    verbosity: 0,
  });

  let pdfDoc: Awaited<typeof loadingTask.promise> | null = null;
  try {
    pdfDoc = await loadingTask.promise;
    const pageCount = Math.min(pdfDoc.numPages, MAX_PDF_PAGES);
    const allLines: PdfExtractedLine[] = [];

    for (let pageNum = 1; pageNum <= pageCount; pageNum += 1) {
      const page = await pdfDoc.getPage(pageNum);
      const textContent = await page.getTextContent();
      const rawItems: PositionedTextItem[] = [];

      for (const raw of textContent.items) {
        if (!('str' in raw) || typeof raw.str !== 'string') continue;
        const trimmed = raw.str
          .replace(/[\u00A0\u2000-\u200B\uFEFF]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();
        if (!trimmed) continue;
        const transform = Array.isArray(raw.transform) ? raw.transform : [0, 0, 0, 0, 0, 0];
        const x = Number(transform[4]) || 0;
        const y = Number(transform[5]) || 0;
        rawItems.push({ str: trimmed, x, y });
      }

      // Sort top-to-bottom (higher Y is higher on PDF page), then left-to-right
      rawItems.sort((a, b) => {
        if (Math.abs(b.y - a.y) > Y_ROW_TOLERANCE) {
          return b.y - a.y;
        }
        return a.x - b.x;
      });

      const pageLines: PdfExtractedLine[] = [];
      for (const item of rawItems) {
        const lastLine = pageLines[pageLines.length - 1];
        if (lastLine && Math.abs(lastLine.y - item.y) <= Y_ROW_TOLERANCE) {
          lastLine.items.push(item);
        } else {
          pageLines.push({
            y: item.y,
            page: pageNum,
            items: [item],
            text: '',
          });
        }
      }

      for (const line of pageLines) {
        line.items.sort((a, b) => a.x - b.x);
        line.text = line.items.map((it) => it.str).join(' ');
        allLines.push(line);
      }
    }

    return parsePdfLinesToStatement(allLines, fileName);
  } catch (err) {
    if (err instanceof StatementParseError) {
      throw err;
    }

    const pdfErr = err as { name?: string; code?: number; message?: string };
    if (pdfErr?.name === 'PasswordException') {
      if (hasPassword || pdfErr.code === PasswordResponses.INCORRECT_PASSWORD) {
        throw new StatementParseError(
          'invalid_password',
          'Incorrect PDF password. Please check the password and try again.',
        );
      }
      throw new StatementParseError(
        'password_required',
        'This PDF is password-protected. Enter the PDF password to unlock it.',
      );
    }

    throw new StatementParseError(
      'invalid_format',
      'Could not read this PDF file. Ensure it is a valid, uncorrupted digital text PDF or export your statement as CSV.',
    );
  } finally {
    if (pdfDoc) {
      try {
        await pdfDoc.cleanup();
      } catch {
        // Ignore cleanup errors
      }
    }
    try {
      await loadingTask.destroy();
    } catch {
      // Ignore cleanup errors
    }
  }
}
