import { describe, expect, it } from "vitest";
import { CHECKIN_LANGUAGES, EMPTY_GUEST, checkGuest, checkParty, checkinCode, countryOptions, documentKey, isCheckinCode, isSignature, latestAdultBirth, matchesGuest, partiesOf, preferredLanguage, signaturePath, type GuestCheckin, type GuestDraft } from "./checkin";
import { CHECKIN_TEXT } from "./checkin-text";

const TODAY = "2026-12-30";
const anna: GuestDraft = { ...EMPTY_GUEST, last_name: " Müller ", first_name: "Anna", birth_date: "1985-04-02", nationality: "DE", document_number: "c01x 00t-47", home_address: "Hauptstr. 1, Berlin", departure_date: "2027-01-06", child_count: 2 };
const guest = (more: Partial<GuestCheckin> = {}): GuestCheckin => ({ ...(checkGuest(anna, TODAY) as { form: GuestCheckin }).form, id: 1, party_id: "a", is_lead: true, code: "K7PM", status: "WAITING", source: "guest", signature: null, language: "de", created_at: "", checked_in_at: null, ...more });

describe("a guest's form", () => {
  it("is tidied, with one spelling for a document number", () => {
    const checked = checkGuest(anna, TODAY, { adultsOnly: true });
    expect(checked).toMatchObject({ form: { last_name: "Müller", document_number: "C01X00T47", phone: null, child_count: 2 } });
  });

  it("takes Arabic names and digits", () => {
    expect(checkGuest({ ...anna, last_name: "بن صالح", first_name: "محمد", document_number: "٠١٢٣٤٥٦٧", phone: "+٢١٦ ٢٠ ١٢٣ ٤٥٦" }, TODAY)).toMatchObject({ form: { last_name: "بن صالح", document_number: "01234567", phone: "+216 20 123 456" } });
  });

  it("names each field to complete or check", () => {
    expect(checkGuest({}, TODAY)).toEqual({ problems: { last_name: "missing", first_name: "missing", birth_date: "missing", nationality: "missing", document_type: "missing", document_number: "missing" } });
    expect(checkGuest({ ...anna, last_name: "<script>", birth_date: "2026-02-30", nationality: "ZZ", document_number: "12", departure_date: "2026-12-01", child_count: 40 }, TODAY, { adultsOnly: true })).toEqual({
      problems: { last_name: "invalid", birth_date: "invalid", nationality: "invalid", document_number: "invalid", departure_date: "invalid", child_count: "invalid" },
    });
  });

  it("is for adults, from their eighteenth birthday", () => {
    expect(latestAdultBirth(TODAY)).toBe("2008-12-30");
    expect(latestAdultBirth("2028-02-29")).toBe("2010-02-28");
    expect(checkGuest({ ...anna, birth_date: "2008-12-31" }, TODAY, { adultsOnly: true })).toEqual({ problems: { birth_date: "adult" } });
    expect(checkGuest({ ...anna, birth_date: "2008-12-30" }, TODAY, { adultsOnly: true })).toHaveProperty("form");
  });
});

describe("a party", () => {
  const paul = { ...EMPTY_GUEST, last_name: "Müller", first_name: "Paul", birth_date: "1984-01-09", nationality: "DE", document_number: "C01X00T48", child_count: 2 };

  it("shares the first adult's address and departure, and counts the children once", () => {
    const { people } = checkParty([anna, paul], TODAY) as { people: { home_address: string; departure_date: string; child_count: number }[] };
    expect(people.map((p) => [p.home_address, p.departure_date, p.child_count])).toEqual([
      ["Hauptstr. 1, Berlin", "2027-01-06", 2],
      ["Hauptstr. 1, Berlin", "2027-01-06", 0],
    ]);
  });

  it("points at the person to correct", () => {
    expect(checkParty([anna, { ...paul, first_name: "" }], TODAY)).toEqual({ problems: [{}, { first_name: "missing" }] });
    expect(checkParty([{ ...anna, home_address: "" }], TODAY)).toEqual({ problems: [{ home_address: "missing" }] });
  });

  it("holds one to nine adults", () => {
    expect(checkParty([], TODAY)).toHaveProperty("problems");
    expect(checkParty(Array(9).fill(anna), TODAY)).toHaveProperty("people");
    expect(checkParty(Array(10).fill(anna), TODAY)).toHaveProperty("problems");
  });

  it("is listed under its first adult", () => {
    const [party] = partiesOf([guest({ id: 2, is_lead: false }), guest()]);
    expect([party.lead.id, party.others.map((o) => o.id)]).toEqual([1, [2]]);
  });
});

describe("a signature", () => {
  it("is kept as lines inside its frame, nothing else", () => {
    const path = signaturePath([[[1.4, 2], [700, -5]], [[3, 3]]]);
    expect(path).toBe("M1 2L600 0");
    expect(isSignature(path)).toBe(true);
    for (const bad of ["", "M1 2", 'M1 2L3 4"/><script>', "M1 2L3 4Z", 7]) expect(isSignature(bad)).toBe(false);
  });
});

describe("finding a guest", () => {
  it("works by code, partial name without accents, document or room", () => {
    const g = guest({ room: { room_number: "1204" } });
    for (const search of ["k7pm", "mul", "anna mull", "C01X", "1204"]) expect([search, matchesGuest(g, search)]).toEqual([search, true]);
    expect(matchesGuest(g, "anna schmidt")).toBe(false);
  });

  it("recognises a returning guest by the document, never by the name", () => {
    expect(documentKey(guest({ last_name: "Mueller" }))).toBe(documentKey(guest()));
    expect(documentKey(guest({ nationality: "AT" }))).not.toBe(documentKey(guest()));
    expect(documentKey(guest({ document_type: "ID_CARD" }))).not.toBe(documentKey(guest()));
  });
});

describe("the public form", () => {
  it("opens in the phone's language, else in English", () => {
    expect(preferredLanguage(["ar-TN", "fr"])).toBe("ar");
    expect(preferredLanguage(["pl-PL", "de"])).toBe("de");
    expect(preferredLanguage(["pl"])).toBe("en");
  });

  it("has every sentence in every language", () => {
    for (const l of CHECKIN_LANGUAGES) {
      expect(Object.keys(CHECKIN_TEXT[l]).sort()).toEqual(Object.keys(CHECKIN_TEXT.fr).sort());
      expect(CHECKIN_TEXT[l].privacy("Hôtel X")).toMatch(/Hôtel X.*6/s);
      expect(countryOptions(l).length).toBeGreaterThan(240);
    }
  });

  it("has an address nobody can guess", () => {
    expect(isCheckinCode(checkinCode(new Uint8Array(20).fill(255)))).toBe(true);
    expect(isCheckinCode("abc")).toBe(false);
  });
});
