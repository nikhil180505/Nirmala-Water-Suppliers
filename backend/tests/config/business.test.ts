function configuredRadius(value: string | undefined) {
  const original = process.env.SEARCH_RADIUS_KM;
  if (value === undefined) delete process.env.SEARCH_RADIUS_KM;
  else process.env.SEARCH_RADIUS_KM = value;
  let radius = 0;
  jest.isolateModules(() => {
    radius = require("../../src/config/business").SEARCH_RADIUS_KM as number;
  });
  if (original === undefined) delete process.env.SEARCH_RADIUS_KM;
  else process.env.SEARCH_RADIUS_KM = original;
  return radius;
}

describe("configurable server-side match radius", () => {
  it("defaults to 6 km, accepts valid overrides, and rejects unsafe values", () => {
    expect(configuredRadius(undefined)).toBe(6);
    expect(configuredRadius("8.5")).toBe(8.5);
    expect(configuredRadius("0")).toBe(6);
    expect(configuredRadius("101")).toBe(6);
    expect(configuredRadius("not-a-number")).toBe(6);
  });
});
