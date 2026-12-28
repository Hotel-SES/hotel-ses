import { describe, expect, it } from "vitest";
import { splitLinks } from "./links";

describe("splitLinks", () => {
  it("finds an address inside a sentence", () => {
    expect(splitLinks("test here https://hotel-ses.vercel.app/meetings/test")).toEqual([
      { text: "test here " },
      { text: "https://hotel-ses.vercel.app/meetings/test", href: "https://hotel-ses.vercel.app/meetings/test" },
    ]);
  });

  it("leaves closing punctuation and unopened brackets out", () => {
    expect(splitLinks("Voir https://x.tn/a. Merci")).toEqual([{ text: "Voir " }, { text: "https://x.tn/a", href: "https://x.tn/a" }, { text: ". Merci" }]);
    expect(splitLinks("(voir https://x.tn/a)")[1]).toEqual({ text: "https://x.tn/a", href: "https://x.tn/a" });
    expect(splitLinks("https://fr.wikipedia.org/wiki/Sousse_(ville)")[0].href).toBe("https://fr.wikipedia.org/wiki/Sousse_(ville)");
  });

  it("adds https to www addresses and keeps several links", () => {
    const parts = splitLinks("www.hotel.tn et http://a.tn/b?c=1");
    expect(parts.map((p) => p.href)).toEqual(["https://www.hotel.tn", undefined, "http://a.tn/b?c=1"]);
  });

  it("never links other schemes", () => {
    expect(splitLinks("javascript:alert(1) ftp://x.tn")).toEqual([{ text: "javascript:alert(1) ftp://x.tn" }]);
  });

  it("returns text without addresses whole", () => {
    expect(splitLinks("Chambre 1023, ligne 2\nmerci")).toEqual([{ text: "Chambre 1023, ligne 2\nmerci" }]);
  });
});
