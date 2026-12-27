import { describe, expect, it } from "vitest";
import {
  getRfqTemplate,
  placeholderValues,
  renderTemplate,
  RFQ_TEMPLATE_KEYS,
  RFQ_TEMPLATES,
  validateTemplate,
  type TemplateContext,
} from "./rfq_templates";

const full: TemplateContext = {
  supplierName: "Alfa Instal SRL",
  contactPerson: "Ion Popescu",
  items: [
    { description: "Pompă 3 kW", qty: 2, unit: "buc", specs: "inox", code: "CR-3-29" },
    { description: "Vană DN50", qty: 1.5, unit: "m", specs: null },
  ],
  senderName: "Vali",
  senderCompany: "Alfa Tehnic",
  senderPhone: "0722 000 111",
  deliveryPlace: "Cluj-Napoca",
  replyByText: "joi, 27 noiembrie",
};

const bare: TemplateContext = {
  ...full,
  contactPerson: null,
  senderCompany: null,
  senderPhone: null,
  deliveryPlace: null,
  replyByText: null,
};

function ok(r: ReturnType<typeof renderTemplate>) {
  if (!r.ok) throw new Error(r.errors.join(" "));
  return r;
}

describe("built-in templates", () => {
  it("has exactly the 5 keys, each valid with no warnings", () => {
    expect(RFQ_TEMPLATE_KEYS).toHaveLength(5);
    for (const key of RFQ_TEMPLATE_KEYS) {
      const t = RFQ_TEMPLATES[key];
      expect(t.key).toBe(key);
      expect(t.name).not.toBe("");
      expect(validateTemplate(t)).toEqual({ errors: [], warnings: [] });
    }
    expect(getRfqTemplate("volum")?.name).toBe("Cantități mari");
    expect(getRfqTemplate("toString")).toBeNull();
  });

  it.each(RFQ_TEMPLATE_KEYS)("%s renders with every field filled", (key) => {
    const r = ok(renderTemplate(RFQ_TEMPLATES[key], full));
    expect(r.subject).toContain("Pompă 3 kW și încă 1 produs");
    expect(r.body.startsWith("Bună ziua, Ion,")).toBe(true);
    expect(r.body).toContain("1. Pompă 3 kW – 2 buc (inox) – cod CR-3-29");
    expect(r.body).toContain("2. Vană DN50 – 1,5 m");
    expect(r.body).toContain("joi, 27 noiembrie");
    expect(r.body).toContain("Cluj-Napoca");
    expect(r.body.endsWith("Mulțumim,\nVali\nAlfa Tehnic\n0722 000 111")).toBe(true);
    expect(r.body).not.toMatch(/\{\{|\}\}/);
    expect(r.body).not.toMatch(/\n{3,}/);
  });

  it.each(RFQ_TEMPLATE_KEYS)("%s drops the lines of empty optional fields", (key) => {
    const r = ok(renderTemplate(RFQ_TEMPLATES[key], bare));
    expect(r.body.startsWith("Bună ziua,\n")).toBe(true);
    expect(r.body).not.toContain("Livrarea ar fi la");
    expect(r.body).not.toContain("până");
    expect(r.body.endsWith("Mulțumim,\nVali")).toBe(true);
    expect(r.body).not.toMatch(/\n{3,}/);
  });

  it("is deterministic", () => {
    const a = renderTemplate(RFQ_TEMPLATES.tehnic, full);
    const b = renderTemplate(RFQ_TEMPLATES.tehnic, structuredClone(full));
    expect(a).toEqual(b);
  });

  it("names the supplier in the first-contact template", () => {
    expect(ok(renderTemplate(RFQ_TEMPLATES.furnizor_nou, full)).body).toContain("să lucrăm cu Alfa Instal SRL");
  });
});

describe("renderTemplate on edited templates", () => {
  it("allows spaces inside braces", () => {
    const r = ok(renderTemplate({ subject: "Ofertă {{ furnizor }}", body: "{{ salut }}\n{{piese}}" }, full));
    expect(r.subject).toBe("Ofertă Alfa Instal SRL");
  });

  it("refuses unknown fields and stray braces", () => {
    const r = renderTemplate({ subject: "Ofertă", body: "{{salut}} {{pret}}\n{{piese}}\n{{firma" }, full);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors.join(" ")).toContain("{{pret}}");
      expect(r.errors.join(" ")).toContain("Acolade neînchise");
    }
  });

  it("refuses a required field with no value", () => {
    const r = renderTemplate(RFQ_TEMPLATES.standard, { ...full, items: [], senderName: "  " });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors.some((e) => e.includes("{{piese}}"))).toBe(true);
      expect(r.errors.some((e) => e.includes("{{expeditor}}"))).toBe(true);
    }
  });

  it("only needs the required fields the template uses", () => {
    const r = ok(renderTemplate({ subject: "Salut", body: "Text liber, fără câmpuri." }, { ...full, items: [] }));
    expect(r.body).toBe("Text liber, fără câmpuri.");
  });

  it("blanks an empty optional field in the subject instead of dropping it", () => {
    const r = ok(renderTemplate({ subject: "Cerere {{firma}} – {{piese_scurt}}", body: "{{piese}}" }, bare));
    expect(r.subject).toBe("Cerere – Pompă 3 kW și încă 1 produs");
  });

  it("never expands placeholders that come from the data", () => {
    const r = ok(renderTemplate(RFQ_TEMPLATES.standard, { ...full, supplierName: "{{firma}}", items: [{ description: "Piesa {{termen}}", qty: null, unit: null, specs: null }] }));
    expect(r.body).toContain("1. Piesa {{termen}}");
  });

  it("keeps data values on one line", () => {
    const r = ok(renderTemplate({ subject: "{{furnizor}}", body: "{{salut}}\n{{piese}}" }, { ...full, supplierName: "Alfa\r\nBcc: x@y.ro", contactPerson: "Ion\nPopescu" }));
    expect(r.subject).toBe("Alfa Bcc: x@y.ro");
    expect(r.body.split("\n")[0]).toBe("Bună ziua, Ion,");
  });

  it("caps the subject and normalises line endings", () => {
    const r = ok(renderTemplate({ subject: "x".repeat(300), body: "a\r\n\r\n\r\n\r\nb  \r\n" }, full));
    expect(r.subject).toHaveLength(200);
    expect(r.body).toBe("a\n\nb");
  });

  it("refuses a body that comes out empty", () => {
    const r = renderTemplate({ subject: "S", body: "{{firma}}\n\n{{termen}}" }, bare);
    expect(r).toEqual({ ok: false, errors: ["Textul iese gol."] });
  });
});

describe("validateTemplate", () => {
  it("flags empty parts, multi-line subjects and the list in the subject", () => {
    expect(validateTemplate({ subject: " ", body: "" }).errors).toEqual(["Subiectul e gol.", "Textul e gol."]);
    expect(validateTemplate({ subject: "a\nb", body: "{{piese}}" }).errors).toEqual(["Subiectul trebuie să fie pe un singur rând."]);
    expect(validateTemplate({ subject: "{{piese}}", body: "{{piese}}" }).errors[0]).toContain("{{piese_scurt}}");
  });

  it("warns when the body has no piece list", () => {
    expect(validateTemplate({ subject: "S", body: "Bună ziua" })).toEqual({
      errors: [],
      warnings: ["Textul nu conține {{piese}}: furnizorul nu va vedea lista pieselor."],
    });
  });
});

describe("placeholderValues", () => {
  it("skips pieces with no description and counts the rest", () => {
    const v = placeholderValues({ ...full, items: [...full.items, { description: "  ", qty: 1, unit: null, specs: null }] });
    expect(v.nr_piese).toBe("2");
    expect(v.piese.split("\n")).toHaveLength(2);
    expect(v.contact).toBe("Ion Popescu");
  });
});
