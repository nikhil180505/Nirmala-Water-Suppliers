const TEST_TOKEN = "test-only-bootstrap-token-with-more-than-32-bytes";

describe("temporary admin bootstrap endpoint", () => {
  let server: import("http").Server;
  let baseUrl: string;
  let transaction: jest.Mock;

  beforeAll(async () => {
    process.env.ADMIN_BOOTSTRAP_TOKEN = TEST_TOKEN;
    transaction = jest.fn();
    jest.doMock("../../src/config/prisma", () => ({
      prisma: { $transaction: transaction },
    }));
    const express = require("express") as typeof import("express");
    const { bootstrapRouter } = require("../../src/routes/bootstrap.routes") as typeof import("../../src/routes/bootstrap.routes");
    const app = express();
    app.use(express.json());
    app.use("/api/admin-bootstrap", bootstrapRouter);
    server = app.listen(0);
    await new Promise<void>((resolve) => server.once("listening", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Test server did not bind a TCP port");
    baseUrl = `http://127.0.0.1:${address.port}/api/admin-bootstrap`;
  });

  afterAll(async () => {
    delete process.env.ADMIN_BOOTSTRAP_TOKEN;
    jest.dontMock("../../src/config/prisma");
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  });

  it("does not reach the database without the temporary bearer token", async () => {
    const response = await fetch(baseUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ phone: "+919876543210", password: "a-long-test-password" }),
    });
    expect(response.status).toBe(404);
    expect(transaction).not.toHaveBeenCalled();
    expect(await response.text()).not.toContain("+919876543210");
  });

  it("rejects mismatched bearer token with 404 without querying database", async () => {
    const response = await fetch(baseUrl, {
      method: "POST",
      headers: {
        authorization: "Bearer wrong-token-with-exact-length-as-test-token-xxxx",
        "content-type": "application/json",
      },
      body: JSON.stringify({ phone: "+919876543210", password: "a-long-test-password" }),
    });
    expect(response.status).toBe(404);
    expect(transaction).not.toHaveBeenCalled();
    expect(await response.text()).not.toContain("+919876543210");
  });

  it("rejects invalid input before starting a database transaction", async () => {
    const response = await fetch(baseUrl, {
      method: "POST",
      headers: { authorization: `Bearer ${TEST_TOKEN}`, "content-type": "application/json" },
      body: JSON.stringify({ phone: "not-a-phone", password: "short" }),
    });
    expect(response.status).toBe(400);
    expect(transaction).not.toHaveBeenCalled();
  });

  it("refuses creation when an admin already exists", async () => {
    transaction.mockImplementation(async (callback: (tx: unknown) => Promise<unknown>) => callback({
      $queryRaw: jest.fn(),
      user: { findFirst: jest.fn().mockResolvedValue({ id: "existing-admin" }), create: jest.fn() },
    }));
    const response = await fetch(baseUrl, {
      method: "POST",
      headers: { authorization: `Bearer ${TEST_TOKEN}`, "content-type": "application/json" },
      body: JSON.stringify({ phone: "+919876543210", password: "a-long-test-password" }),
    });
    expect(response.status).toBe(409);
    expect(transaction).toHaveBeenCalledTimes(1);
    expect(await response.text()).not.toContain("a-long-test-password");
  });

  it("creates the first admin with a normalized phone and no email identity", async () => {
    const create = jest.fn().mockResolvedValue({ id: "mock-admin-id", role: "ADMIN" });
    const acquireLock = jest.fn().mockResolvedValue([{ locked: 1 }]);
    transaction.mockImplementation(async (callback: (tx: unknown) => Promise<unknown>) => callback({
      $queryRaw: acquireLock,
      user: {
        findFirst: jest.fn().mockResolvedValue(null),
        create,
      },
    }));
    const response = await fetch(baseUrl, {
      method: "POST",
      headers: { authorization: `Bearer ${TEST_TOKEN}`, "content-type": "application/json" },
      body: JSON.stringify({ phone: " 98765 43210 ", password: "a-long-test-password" }),
    });
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ success: true });
    expect(acquireLock).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ email: null, phone: "+919876543210", role: "ADMIN" }),
    }));
    expect(create.mock.calls[0][0].data.passwordHash).not.toBe("a-long-test-password");
  });

  it("rejects an already-registered phone without creating an admin", async () => {
    const create = jest.fn().mockRejectedValue({ code: "P2002" });
    transaction.mockImplementation(async (callback: (tx: unknown) => Promise<unknown>) => callback({
      $queryRaw: jest.fn(),
      user: { findFirst: jest.fn().mockResolvedValue(null), create },
    }));
    const response = await fetch(baseUrl, {
      method: "POST",
      headers: { authorization: `Bearer ${TEST_TOKEN}`, "content-type": "application/json" },
      body: JSON.stringify({ phone: "+919876543210", password: "a-long-test-password" }),
    });
    expect(response.status).toBe(409);
    expect(create).toHaveBeenCalledTimes(1);
    expect(await response.text()).not.toContain("+919876543210");
  });
});
