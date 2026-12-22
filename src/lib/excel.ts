"use client";
// Reads and writes Excel files in the browser. Files never leave the computer.
import type { Cell } from "./spreadsheet.ts";

export async function readTable(file: File): Promise<Cell[][]> {
  if (/\.(csv|txt)$/i.test(file.name)) {
    const { default: Papa } = await import("papaparse");
    return Papa.parse<string[]>(await file.text(), { skipEmptyLines: false }).data;
  }
  const { readSheet } = await import("read-excel-file/browser");
  return (await readSheet(file)) as Cell[][];
}

export interface Column<T> {
  name: string;
  width: number;
  value: (row: T) => string | number | null;
  /** An Excel number format, such as "#,##0.00". */
  format?: string;
}

/** Text is saved as text, so words copied from an email can never run as an Excel formula. */
export async function saveTable<T>(fileName: string, columns: Column<T>[], rows: T[]): Promise<void> {
  const { default: writeExcelFile } = await import("write-excel-file/browser");
  const heading = columns.map((c) => ({ value: c.name, type: String, fontWeight: "bold" as const }));
  const body = rows.map((row) =>
    columns.map((c) => {
      const value = c.value(row);
      if (value === null || value === "") return null;
      return typeof value === "number" ? { value, type: Number, ...(c.format ? { format: c.format } : {}) } : { value, type: String };
    }),
  );
  await writeExcelFile([heading, ...body], { columns: columns.map(({ width }) => ({ width })), stickyRowsCount: 1 }).toFile(fileName);
}
