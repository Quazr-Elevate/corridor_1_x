import type { DealDocument, TermSheet } from "@/lib/trade";

const headings = [
  "Goods",
  "Quantity",
  "Price",
  "Payment",
  "Shipment",
  "Inspection",
  "Late delivery",
  "Quality",
  "Claims",
  "Force majeure",
  "Law and disputes",
  "This contract follows",
];
const groups = ["Commercial", "Payment", "Fulfilment", "Risks & obligations", "Legal & signatures"];

// The API supplies legal text, not structured risk data. Only index unambiguous
// purchase v1 clauses. Never supply defaults or change the text being signed.
export function indexContract(body: string, code: string) {
  const plain = { breaks: [0, body.length], tabs: [], groups: ["Full contract"], risks: [], reference: null };
  if (!body.startsWith(`PURCHASE CONTRACT\nReference ${code}-PC · Template purchase v1\n`)) return plain;
  const clauses = Array.from(body.matchAll(/^(\d+)\. (.*)$/gm));
  if (
    clauses.length < 12 ||
    clauses.length > 13 ||
    !headings.every(
      (name, i) => clauses[i][1] === String(i + 1) && clauses[i][2].startsWith(name + (i === 11 ? " " : ": ")),
    )
  )
    return plain;
  const reference = /term sheet version (\d+) \(reference ([a-f0-9]{12})\)\.$/.exec(clauses[11][2]);
  const rules: [number, string, string, RegExp, string, string][] = [
    [
      7,
      "Late delivery",
      "of contract value",
      /^Late delivery: (\d+(?:\.\d+)?) % of the contract value, as liquidated damages\.$/,
      "",
      "%",
    ],
    [
      8,
      "Quality shortfall",
      "of contract value",
      /^Quality: where the goods fall short of the quality in clause 1, (\d+(?:\.\d+)?) % of the contract value, as liquidated damages\.$/,
      "",
      "%",
    ],
    [
      9,
      "Claim window",
      "from discharge",
      /^Claims: the Buyer notifies any claim against the Seller within (\d+) days of discharge\.$/,
      "",
      " days",
    ],
    [
      2,
      "Quantity tolerance",
      "at buyer’s option",
      /^Quantity: .+, (\d+(?:\.\d+)?) % more or less at the Buyer's option\.$/,
      "±",
      "%",
    ],
  ];
  const risks = rules.flatMap(([number, label, detail, pattern, prefix, unit]) => {
    const clause = clauses[number - 1];
    const match = pattern.exec(clause[2]);
    return match ? [{ number, label, detail, value: prefix + match[1] + unit, offset: clause.index }] : [];
  });
  return {
    breaks: [0, clauses[3].index, clauses[4].index, clauses[6].index, clauses[10].index, body.length],
    tabs: ["Goods", "Payment", "Delivery", "Risks", "Legal"],
    groups,
    risks,
    reference,
  };
}

export function matchingSheet(doc: DealDocument, terms: TermSheet[], reference: RegExpExecArray | null) {
  return (
    reference &&
    terms.find(
      (t) =>
        (t.status === "agreed" || t.status === "superseded") &&
        t.version === Number(reference[1]) &&
        t.contentSha256?.startsWith(reference[2]) &&
        t.currency === doc.currency,
    )
  );
}
