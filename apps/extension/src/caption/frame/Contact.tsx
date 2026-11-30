// #5 Call, write or find them: the contact card in More. The page side reads the whole page (the parts Clean hid
// too) with the engine's findContacts; this lists what it found, each with the one action that fits: Call (tel:),
// Write (mailto:), Open (the contact page), plus Copy and Show on page. Page text only, read inside the browser.
import { useEffect, useState } from "react";
import type { ActionItem, CleanReport, ContactItem } from "../../messages";
import { ActionRow, CopyButton, Note, ReachLink, Rows, Section, ShowMe, useCopy, type IconKind } from "./kit";
import { send, tabId } from "./send";

/** Kept here for the sections that import it from Contact (round 3); the kit owns it now. */
export { copy } from "./kit";

const LABEL: Record<ContactItem["kind"], string> = {
  phone: "Phone",
  email: "E-mail",
  address: "Address",
  hours: "Hours",
  contactPage: "Contact page",
};
const ICON: Record<ContactItem["kind"], IconKind> = { phone: "phone", email: "email", address: "address", hours: "hours", contactPage: "contactPage" };

const digits = (s: string) => s.replace(/\D/g, "");
const words = (s: string) => s.toLowerCase().replace(/^(?:address|hours|phone|e-?mail|tel\.?)\s*:\s*/i, "").replace(/[\s.,;:–-]+/g, " ").trim();

/**
 * U-56 (EO-11, EF-14): a contact already listed under "What this page asks of you" is not listed again. A phone matches
 * by its digits (7 or more), an e-mail by its address, an address or hours by their words (either holding the other).
 */
export function dedupeContacts(contacts: readonly ContactItem[], actions: readonly Pick<ActionItem, "kind" | "text" | "href" | "value" | "quote">[]): ContactItem[] {
  const phones = new Set<string>();
  const mails = new Set<string>();
  const texts: string[] = [];
  for (const a of actions) {
    if (a.kind !== "contact" && a.kind !== "hours") continue;
    if (a.href?.startsWith("tel:")) phones.add(digits(a.href));
    if (a.href?.startsWith("mailto:")) mails.add(a.href.slice(7).toLowerCase());
    for (const t of [a.text, a.value, a.quote]) if (t) { texts.push(words(t)); const d = digits(t); if (d.length >= 7) phones.add(d); }
  }
  return contacts.filter((c) => {
    if (c.kind === "phone") { const d = digits(c.href ?? c.text); return !(d.length >= 7 && [...phones].some((p) => p.endsWith(d) || d.endsWith(p))); }
    if (c.kind === "email") return !mails.has((c.href?.replace(/^mailto:/, "") ?? c.text).toLowerCase()) && !texts.some((t) => t.includes(c.text.toLowerCase()));
    if (c.kind === "address" || c.kind === "hours") { const w = words(c.text); return !(w.length > 4 && texts.some((t) => t.includes(w) || (t.length > 4 && w.includes(t)))); }
    return true;
  });
}

export function ContactSection(props: { report: CleanReport; actions?: readonly ActionItem[] | null }) {
  const { report } = props;
  const [found, setItems] = useState<ContactItem[] | null>(null);
  const items = found && props.actions ? dedupeContacts(found, props.actions) : found;
  const copier = useCopy();
  const [problem, setProblem] = useState<string | null>(null);

  // Asked once each time More opens (this section mounts with More); `report` changes as parts come back, and with
  // them whether an item sits in a hidden part.
  useEffect(() => {
    let live = true;
    void send<"distill:caption:contact">({ type: "distill:caption:contact" }).then(
      (list) => { if (live) setItems(list); },
      () => { if (live) setItems([]); },
    );
    return () => { live = false; };
  }, [report.restored.length]);

  if (!items?.length) return null;

  const show = async (id: string) => {
    setProblem(null);
    try { await send({ type: "distill:caption:showContact", id }); } catch (e) { setProblem(e instanceof Error ? e.message : String(e)); }
  };

  return (
    <Section id="cap-contact-h" title="Contact" count={items.length} testid="cap-contact" className="contact">
      <Rows className="acts-cols">
        {items.map((it) => (
          <ActionRow key={it.id} testid="cap-contact-item" attrs={{ "data-kind": it.kind }} icon={ICON[it.kind]} kind={LABEL[it.kind]}
            text={it.text} textClass="contact-text"
            sub={it.hidden ? <span className="k-sub k-hidden" title="In a part Distill hid. Original shows it.">In a part Distill hid</span> : undefined}
            // U-56 (EF-14): the same order and columns as the things to do: the primary, Show me, Copy.
            acts={<>
              <span className="act-main">
                <ReachLink href={it.kind === "phone" || it.kind === "email" ? it.href : undefined} />
                {it.kind === "contactPage" && it.href && (
                  <button type="button" className="btn" onClick={() => { void chrome.tabs.update(tabId, { url: it.href as string }); }}>Open</button>
                )}
              </span>
              {!it.hidden && <span className="act-show"><ShowMe onClick={() => void show(it.id)} label={`Show me: ${it.text.slice(0, 60)}`} /></span>}
              <span className="act-copy"><CopyButton copied={copier.copied(it.id)} onClick={() => void copier.copy(it.id, it.kind === "contactPage" && it.href ? it.href : it.text)}
                label={`Copy ${LABEL[it.kind].toLowerCase()}`} /></span>
            </>} />
        ))}
      </Rows>
      {(problem ?? copier.problem) && <Note role="status">{problem ?? copier.problem}</Note>}
    </Section>
  );
}
