import ExcelJS from 'exceljs';
import type { GraderLabel } from '../graders/graders.service.js';

export interface ExportFile {
  id: string;
  kind: string;
  fileName: string;
  content: Uint8Array[];
  extraction: unknown;
}

export interface ExportItem {
  sourceFileId: string | null;
  sourceRef: unknown;
  essayText: string;
  status: string;
  scores: Record<string, number> | null;
  summary: string | null;
  final: boolean;
  /** The student's result page; only finalized essays have one. */
  link?: string | null;
}

const IELTS_CRITERIA = [
  { key: 'task_response', name: 'Task Response' },
  { key: 'coherence_cohesion', name: 'Coherence & Cohesion' },
  { key: 'lexical_resource', name: 'Lexical Resource' },
  { key: 'grammatical_range_accuracy', name: 'Grammatical Range & Accuracy' },
];

type Column = [string, (i: ExportItem) => string | number | null];

const flagsOf = (i: ExportItem) => (i.sourceRef as { flags?: number } | null)?.flags;

/** Score columns, named after the batch's custom grader when it has one; exam batches add the taker's flags, finalized essays a link for the student. */
export function scoreColumns(grader: GraderLabel | null, exam = false, links = false): Column[] {
  const outOf = grader ? ` (/${grader.scaleMax})` : '';
  return [
    [`Overall${outOf}`, (i) => i.scores?.overall ?? null],
    ...(grader?.criteria ?? IELTS_CRITERIA).map(({ key, name }): Column => [`${name}${outOf}`, (i) => i.scores?.[key] ?? null]),
    ['Feedback', (i) => i.summary],
    ['Grading status', (i) => (i.scores ? (i.final ? 'Teacher final' : 'AI draft') : `Not graded (${i.status})`)],
    ...(exam ? [['Exam flags', (i: ExportItem) => flagsOf(i) ?? null] as Column] : []),
    ...(links ? [['Student link', (i: ExportItem) => i.link ?? null] as Column] : []),
  ];
}

/**
 * The teacher's own spreadsheet with score columns appended to the essays'
 * rows, when the whole batch came from one .xlsx; otherwise a plain results sheet.
 */
export async function buildBatchWorkbook(grader: GraderLabel | null, files: ExportFile[], items: ExportItem[]): Promise<Buffer> {
  const columns = scoreColumns(grader, items.some((i) => flagsOf(i) !== undefined), items.some((i) => i.link));
  const scoreCells = (item: ExportItem) => columns.map(([, read]) => read(item));
  const workbook = new ExcelJS.Workbook();
  const only = files.length === 1 ? files[0] : null;
  const mapping = (only?.extraction as { mapping?: { sheet: string; header_row: number } } | null)?.mapping;

  if (only?.kind === 'xlsx' && mapping) {
    await workbook.xlsx.load(Buffer.from(only.content[0]) as unknown as ArrayBuffer);
    const sheet = workbook.getWorksheet(mapping.sheet);
    if (sheet) {
      const first = sheet.columnCount + 1;
      if (mapping.header_row >= 0) {
        columns.forEach(([title], k) => {
          const cell = sheet.getRow(mapping.header_row + 1).getCell(first + k);
          cell.value = title;
          cell.font = { bold: true };
        });
      }
      for (const item of items) {
        const row = (item.sourceRef as { row?: number } | null)?.row;
        if (typeof row !== 'number') continue;
        scoreCells(item).forEach((value, k) => {
          sheet.getRow(row + 1).getCell(first + k).value = value;
        });
      }
      return Buffer.from(await workbook.xlsx.writeBuffer());
    }
  }

  const names = new Map(files.map((f) => [f.id, f.fileName]));
  const sheet = workbook.addWorksheet('Results');
  sheet.addRow(['Student', 'File', 'Essay', ...columns.map(([title]) => title)]).font = { bold: true };
  for (const item of items) {
    const label = (item.sourceRef as { studentLabel?: string | null } | null)?.studentLabel ?? null;
    sheet.addRow([label, item.sourceFileId ? names.get(item.sourceFileId) ?? null : null, item.essayText, ...scoreCells(item)]);
  }
  sheet.getColumn(3).width = 60;
  return Buffer.from(await workbook.xlsx.writeBuffer());
}
