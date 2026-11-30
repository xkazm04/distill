// U-56 (EO-11, EF-14): To do lists a contact once. A contact already among the things to do is not listed again.
import { describe, expect, it } from "vitest";
import type { ActionItem, ContactItem } from "../../messages";
import { dedupeContacts } from "./Contact";

const contact = (id: string, kind: ContactItem["kind"], text: string, href?: string): ContactItem => ({ id, kind, text, hidden: false, ...(href ? { href } : {}) });
const action = (kind: ActionItem["kind"], text: string, over: Partial<ActionItem> = {}): ActionItem =>
  ({ id: `a-${text}`, kind, text, blockId: "b0", quote: text, ...over });

describe("dedupeContacts", () => {
  const contacts = [
    contact("k0", "phone", "+420 377 912 345", "tel:+420377912345"),
    contact("k1", "email", "info@lipova.cz", "mailto:info@lipova.cz"),
    contact("k2", "address", "Hlavní 1, 330 11 Lipová Lhota"),
    contact("k3", "hours", "Po, St 8.00 - 12.00, 13.00 - 17.00"),
    contact("k4", "contactPage", "Kontakty", "https://lipova.cz/kontakty"),
  ];

  it("drops a phone, an e-mail, an address and hours that the things to do already list", () => {
    const actions = [
      action("contact", "Call 377 912 345", { href: "tel:377912345" }),
      action("contact", "Write to info@lipova.cz", { href: "mailto:info@lipova.cz" }),
      action("contact", "Address: Hlavní 1, 330 11 Lipová Lhota"),
      action("hours", "Hours: Po, St 8.00 - 12.00, 13.00 - 17.00"),
    ];
    expect(dedupeContacts(contacts, actions).map((c) => c.id)).toEqual(["k4"]);
  });

  it("keeps every contact when the things to do hold none of them (a deadline is not a contact)", () => {
    const actions = [action("deadline", "Send by 15 March 2026"), action("payment", "Pay 500 Kč to 123456789/0100")];
    expect(dedupeContacts(contacts, actions)).toEqual(contacts);
    expect(dedupeContacts(contacts, [])).toEqual(contacts);
  });

  it("keeps a different number of the same office", () => {
    const actions = [action("contact", "Call 377 912 999", { href: "tel:377912999" })];
    expect(dedupeContacts(contacts, actions).map((c) => c.id)).toContain("k0");
  });
});
