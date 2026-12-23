import { describe, expect, it } from 'vitest';
import { csvCell, toCsv } from '../services/csv.js';

describe('csv export', () => {
  it('escapes quotes, commas and newlines', () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
  });
  it('neutralises spreadsheet formulas', () => {
    expect(csvCell('=HYPERLINK("x")')).toContain("'=");
    expect(csvCell('+1')).toBe("'+1");
  });
  it('builds rows with headers', () => {
    expect(toCsv(['a', 'b'], [[1, null]])).toBe('a,b\r\n1,');
  });
});
