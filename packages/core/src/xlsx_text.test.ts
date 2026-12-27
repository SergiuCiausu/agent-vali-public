import { describe, expect, it } from "vitest";
import { strToU8, zipSync } from "fflate";
import { xlsxToText } from "./xlsx_text";

/** The smallest .xlsx Excel writes: workbook, shared strings, one sheet. */
function workbook(): Uint8Array {
  return zipSync({
    "xl/workbook.xml": strToU8('<workbook><sheets><sheet name="Ofertă" sheetId="1" r:id="rId1"/></sheets></workbook>'),
    "xl/sharedStrings.xml": strToU8('<sst><si><t>Produs</t></si><si><t>Preț</t></si><si><r><t>Pompă </t></r><r><t>Magna3 &amp; cap</t></r></si></sst>'),
    "xl/worksheets/sheet1.xml": strToU8(
      '<worksheet><sheetData>' +
        '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row>' +
        '<row r="2"><c r="A2" t="s"><v>2</v></c><c r="C2"><v>1250.5</v></c></row>' +
        '<row r="3"><c r="A3" t="inlineStr"><is><t>Transport</t></is></c><c r="B3"><v>80</v></c></row>' +
        '</sheetData></worksheet>',
    ),
  });
}

describe("xlsxToText", () => {
  it("reads shared and inline strings, numbers and gaps", () => {
    expect(xlsxToText(workbook())).toBe("# Ofertă\nProdus\tPreț\nPompă Magna3 & cap\t\t1250.5\nTransport\t80");
  });
  it("throws on something that isn't a zip", () => {
    expect(() => xlsxToText(strToU8("nu e excel"))).toThrow();
  });
});
