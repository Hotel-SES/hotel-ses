import { describe, expect, it } from "vitest";
import { authEmail, isValidUsername, normalizeUsername, passwordProblem, proposeUsername } from "./accounts";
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
  it("draws from the employee when there is one, else from the account", () => {
    expect(avatarSrc({ staffId: 12, accountId: "3F2A-uuid" })).toBe("/avatars/e12.svg");
    expect(avatarSrc({ staffId: null, accountId: "3F2A9C00-1B2C-4D5E-8F90-ABCDEF012345" })).toBe("/avatars/a3f2a9c00-1b2c-4d5e-8f90-abcdef012345.svg");
    expect(avatarSrc({})).toBeNull();
  });

  it("only builds seeds the avatar route accepts", () => {
    for (const src of [avatarSrc({ staffId: 12 }), avatarSrc({ accountId: "3F2A9C00-1B2C-4D5E-8F90-ABCDEF012345" })]) {
      expect(AVATAR_SEED_PATTERN.test(src!.slice("/avatars/".length, -".svg".length))).toBe(true);
    }
    for (const seed of ["", "e", "x12", "e12/../secret", "e<script>"]) expect(AVATAR_SEED_PATTERN.test(seed)).toBe(false);
  });

  it("takes initials from the first and last words", () => {
    expect(initials("Sami Ben Salah")).toBe("SS");
    expect(initials("élodie")).toBe("É");
    expect(initials("  ")).toBe("");
  });
});
