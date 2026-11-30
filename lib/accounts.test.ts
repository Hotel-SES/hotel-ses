import { describe, expect, it } from "vitest";
import { authEmail, defaultAccessRole, isValidUsername, normalizeUsername, passwordProblem, proposeUsername, TEMPORARY_PASSWORD_DAYS, temporaryPasswordExpired, temporaryPasswordExpiry } from "./accounts";
import { AVATAR_SEED_PATTERN, avatarSrc, initials } from "./avatar";

describe("proposeUsername", () => {
  it("writes prenom.nom in lowercase", () => {
    expect(proposeUsername("Sami Trabelsi")).toBe("sami.trabelsi");
    expect(proposeUsername("  Amel   Gharbi ")).toBe("amel.gharbi");
  });

  it("removes accents and joins a family name in several words", () => {
    expect(proposeUsername("Élodie Ben Saïd")).toBe("elodie.bensaid");
    expect(proposeUsername("Jean-Noël O’Brien")).toBe("jean.noelobrien");
  });

  it("adds a number when the name is taken", () => {
    expect(proposeUsername("Sami Trabelsi", ["sami.trabelsi"])).toBe("sami.trabelsi2");
    expect(proposeUsername("Sami Trabelsi", ["sami.trabelsi", "sami.trabelsi2"])).toBe("sami.trabelsi3");
  });

  it("always proposes a username the app accepts", () => {
    const names = ["Sami Trabelsi", "Li", "A B", "Mohamed Amine Ben Abdallah Ben Mohamed Salah El Tounsi", "Élodie Ben Saïd"];
    for (const name of names) expect(isValidUsername(proposeUsername(name, [proposeUsername(name)]))).toBe(true);
  });

  it("proposes nothing for a name without letters", () => {
    expect(proposeUsername("")).toBe("");
    expect(proposeUsername(" - ")).toBe("");
  });
});

describe("temporary passwords", () => {
  it("lapse after the set number of days", () => {
    const given = new Date("2026-11-30T10:00:00Z");
    const deadline = temporaryPasswordExpiry(given);
    expect(Date.parse(deadline) - given.getTime()).toBe(TEMPORARY_PASSWORD_DAYS * 864e5);
    expect(temporaryPasswordExpired(deadline, Date.parse(deadline) - 1)).toBe(false);
    expect(temporaryPasswordExpired(deadline, Date.parse(deadline))).toBe(true);
  });

  it("never lapse without a deadline or with an unreadable one", () => {
    expect(temporaryPasswordExpired(undefined)).toBe(false);
    expect(temporaryPasswordExpired(null)).toBe(false);
    expect(temporaryPasswordExpired("not a date")).toBe(false);
  });
});

describe("defaultAccessRole", () => {
  it("gives the front desk and the two team services their role, everyone else the basic one", () => {
    expect(defaultAccessRole("RECEPTION")).toBe("reception");
    expect(defaultAccessRole("TECHNICAL")).toBe("maintenance");
    expect(defaultAccessRole("HOUSEKEEPING")).toBe("housekeeping");
    for (const department of ["FOOD_AND_BEVERAGE", "SECURITY", "MANAGEMENT", "HUMAN_RESOURCES", "FINANCE_AND_ACCOUNTING", ""]) expect(defaultAccessRole(department)).toBe("staff");
  });
});

describe("usernames and passwords", () => {
  it("normalizes before checking", () => {
    expect(normalizeUsername(" S.Trabelsi ")).toBe("s.trabelsi");
    expect(isValidUsername("s.trabelsi")).toBe(true);
    expect(isValidUsername("S.Trabelsi")).toBe(false);
    expect(isValidUsername("ab")).toBe(false);
    expect(isValidUsername(".sami")).toBe(false);
    expect(authEmail("S.Trabelsi")).toBe("s.trabelsi@staff.hotel-ses.local");
  });

  it("asks for ten characters with letters and digits", () => {
    expect(passwordProblem("court1")).not.toBeNull();
    expect(passwordProblem("seulementdeslettres")).not.toBeNull();
    expect(passwordProblem("1234567890")).not.toBeNull();
    expect(passwordProblem("motdepasse2026")).toBeNull();
  });
});

describe("avatars", () => {
  it("draws from the username when there is one, else from the employee number", () => {
    expect(avatarSrc({ username: "sami.trabelsi", staffId: 12 })).toMatch(/^\/avatars\/usami\.trabelsi\.svg\?v=\d+$/);
    expect(avatarSrc({ username: null, staffId: 12 })).toMatch(/^\/avatars\/e12\.svg\?v=\d+$/);
    expect(avatarSrc({})).toBeNull();
  });

  it("gives a new face when the username changes, and the same one otherwise", () => {
    expect(avatarSrc({ username: "sami.trabelsi", staffId: 12 })).not.toBe(avatarSrc({ username: "s.trabelsi", staffId: 12 }));
    expect(avatarSrc({ username: "sami.trabelsi", staffId: 12 })).toBe(avatarSrc({ username: "Sami.Trabelsi", staffId: 99 }));
  });

  it("only builds seeds the avatar route accepts", () => {
    const seedOf = (src: string | null) => src!.slice("/avatars/".length, src!.indexOf(".svg"));
    for (const name of ["Sami Trabelsi", "Li", "Élodie Ben Saïd", "Mohamed Amine Ben Abdallah Ben Mohamed Salah El Tounsi"]) {
      expect(AVATAR_SEED_PATTERN.test(seedOf(avatarSrc({ username: proposeUsername(name) })))).toBe(true);
    }
    for (const username of ["demo.it", "a_b-c.9", "abc"]) expect(AVATAR_SEED_PATTERN.test(seedOf(avatarSrc({ username })))).toBe(true);
    expect(AVATAR_SEED_PATTERN.test(seedOf(avatarSrc({ staffId: 12 })))).toBe(true);
    for (const seed of ["", "e", "u", "x12", "e12/../secret", "u../secret", "u<script>", "uab", "e12a"]) expect(AVATAR_SEED_PATTERN.test(seed)).toBe(false);
  });

  it("takes initials from the first and last words", () => {
    expect(initials("Sami Ben Salah")).toBe("SS");
    expect(initials("élodie")).toBe("É");
    expect(initials("  ")).toBe("");
  });
});
