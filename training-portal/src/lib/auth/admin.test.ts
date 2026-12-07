import { afterEach, describe, expect, it } from "vitest";
import { isAdminCheck } from "./admin";

const env = { ...process.env };
afterEach(() => {
  process.env = { ...env };
});

describe("isAdminCheck", () => {
  it("accepts listed user IDs", () => {
    process.env.ADMIN_IDS = "111111111111111111";
    process.env.ADMIN_ROLES = "";
    expect(isAdminCheck("111111111111111111", [])).toBe(true);
    expect(isAdminCheck("222222222222222222", ["SL"])).toBe(false);
  });

  it("accepts a role given by ID, even if it has no name in the role map", () => {
    process.env.ADMIN_IDS = "111111111111111111";
    process.env.ADMIN_ROLES = "633772549595070478";
    expect(isAdminCheck("222222222222222222", [], ["633772549595070478"])).toBe(true);
    expect(isAdminCheck("222222222222222222", [], ["999999999999999999"])).toBe(false);
    expect(isAdminCheck("111111111111111111", [])).toBe(true);
  });

  it("matches role names ignoring case, spaces and hyphens", () => {
    process.env.ADMIN_IDS = "";
    process.env.ADMIN_ROLES = "training-officer";
    expect(isAdminCheck("2", ["training officer"])).toBe(true);
    expect(isAdminCheck("2", ["Training Officer"])).toBe(true);
    expect(isAdminCheck("2", ["SL"])).toBe(false);
  });
});
