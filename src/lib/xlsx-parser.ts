import Papa from "papaparse";
import readXlsxFile from "read-excel-file/node";

export async function convertXlsxBufferToCsv(buffer: Buffer): Promise<string> {
  const rawRows = await readXlsxFile(buffer);
  const rows: string[][] = rawRows.map((row) =>
    row.map((cell) => {
      if (cell instanceof Date) {
        return cell.toISOString().slice(0, 10);
      }
      if (cell === null || cell === undefined) return "";
      return String(cell);
    })
  );
  return Papa.unparse(rows);
}
