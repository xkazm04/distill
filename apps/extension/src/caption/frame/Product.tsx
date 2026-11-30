// Round 4, card r4-07: a product page's facts in one card, at the top of More. The page side reads the shop's
// structured data first, then its labels and tables (engine readProduct; no AI, nothing fetched). U-66: the facts the
// page shows are named in one line with "Show me the price", not repeated; a row is left for a fact from the data (it
// says so) or in a part Clean hid; the specifications are behind a disclosure, each with Show me. Prices stay in the
// page's words: round 3's prices in your terms add the reader's currency on the page itself.
import { useEffect, useState } from "react";
import type { ProductFact, ProductFactKind } from "@distill/engine";
import type { CleanReport, ContentReplies } from "../../messages";
import { FactRow, Facts, Note, Section, ShowMe, type IconKind } from "./kit";
import { send } from "./send";
import "./video.css";

const KIND_WORDS: Record<ProductFactKind, string> = {
  price: "Price", oldPrice: "Before", stock: "Stock", delivery: "Delivery", warranty: "Warranty", returns: "Returns", spec: "",
};

const KIND_ICON: Record<ProductFactKind, IconKind> = {
  price: "price", oldPrice: "price", stock: "stock", delivery: "delivery", warranty: "warranty", returns: "returns", spec: "spec",
};

/** U-66: a fact's kind in a sentence ("the price", "stock"). */
const SEEN_WORDS: Record<ProductFactKind, string> = {
  price: "price", oldPrice: "price before", stock: "stock", delivery: "delivery", warranty: "warranty", returns: "returns", spec: "details",
};

/** "Price, stock, delivery, warranty and returns are on the page." Each kind once, in card order. */
export function onPageLine(seen: readonly Pick<ProductFact, "kind">[]): string {
  const kinds = [...new Set(seen.map((f) => SEEN_WORDS[f.kind]))];
  if (!kinds.length) return "";
  const list = kinds.length === 1 ? kinds[0]! : `${kinds.slice(0, -1).join(", ")} and ${kinds[kinds.length - 1]}`;
  const one = kinds.length === 1 && seen.length === 1;
  return `${list.charAt(0).toUpperCase()}${list.slice(1)} ${one ? "is" : "are"} on the page.`;
}

/** Read once per strip (one page), when More first opens. */
type Read = ContentReplies["distill:caption:product"];
let once: Promise<Read> | null = null;
const productOnce = () => (once ??= send<"distill:caption:product">({ type: "distill:caption:product" }).catch(() => null));

/** The English kind, and the page's own label beside it when it differs ("Stock · Dostupnost"). */
function labelOf(f: ProductFact): string {
  const kind = KIND_WORDS[f.kind];
  if (!kind) return f.label;
  return f.label && f.label.toLowerCase() !== kind.toLowerCase() ? `${kind} · ${f.label}` : kind;
}

export function ProductSection(_props: { report: CleanReport; setReport: (r: CleanReport) => void }) {
  const [facts, setFacts] = useState<Read>(null);
  const [gone, setGone] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void productOnce().then((x) => { if (live) setFacts(x); });
    return () => { live = false; };
  }, []);
  if (!facts?.facts.length) return null;

  const show = async (f: ProductFact) => {
    const r = await send<"distill:caption:showProduct">({ type: "distill:caption:showProduct", id: f.id }).catch(() => ({ found: false }));
    setGone(r.found ? null : f.id);
  };
  // U-66 (EF-29): a fact the person can read on the page is not repeated here; one line names them, with "Show me the
  // price". Rows are left for what the page does not show: facts from the shop's data, or in a part Clean hid.
  const onPage = new Set(facts.onPage ?? []);
  const main = facts.facts.filter((f) => f.kind !== "spec" && !(f.from === "page" && onPage.has(f.id)));
  const seen = facts.facts.filter((f) => f.kind !== "spec" && f.from === "page" && onPage.has(f.id));
  const specs = facts.facts.filter((f) => f.kind === "spec");
  const lead = seen.find((f) => f.kind === "price") ?? seen[0];
  const row = (f: ProductFact) => (
    <FactRow key={f.id} className={f.kind === "price" ? "product-price" : f.kind === "oldPrice" ? "product-old" : undefined}
      emphasis={f.kind === "price" ? "strong" : f.kind === "oldPrice" ? "old" : undefined}
      testid="cap-product-fact" attrs={{ "data-kind": f.kind, "data-from": f.from }}
      icon={KIND_ICON[f.kind]} label={labelOf(f)} labelTitle={f.label} valueTestid="cap-product-value"
      value={<>{f.value}{gone === f.id && <span className="note"> That part of the page is no longer shown.</span>}</>}
      from={f.from === "page"
        ? <ShowMe onClick={() => void show(f)} label={`Show me: ${labelOf(f)}`} testid="cap-product-show" />
        : <span title="Read from the shop's structured data: it has no place on the page to show.">From data</span>} />
  );

  return (
    <Section id="cap-product-h" title={<>This product <span className="chip sm" data-src="none" title="Read from the page on this device, no AI.">No AI</span></>} testid="cap-product" className="product">
      {facts.name && <p className="product-name" data-testid="cap-product-name">{facts.name}</p>}
      {lead && (
        <p className="product-seen" data-testid="cap-product-seen">
          {onPageLine(seen)}{" "}
          <ShowMe onClick={() => void show(lead)} label={`Show me the ${SEEN_WORDS[lead.kind]}`} testid="cap-product-seen-show">
            {`Show me the ${SEEN_WORDS[lead.kind]}`}
          </ShowMe>
          {gone === lead.id && <span className="note"> That part of the page is no longer shown.</span>}
        </p>
      )}
      {main.length > 0 && <Facts className="product-card">{main.map(row)}</Facts>}
      {specs.length > 0 && (
        <details className="product-specs" open={main.length === 0 && !lead}>
          <summary data-testid="cap-product-specs">Specifications ({specs.length})</summary>
          <Facts className="product-card">{specs.map(row)}</Facts>
        </details>
      )}

    </Section>
  );
}
