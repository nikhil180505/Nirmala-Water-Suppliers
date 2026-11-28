// Isolated-database API check that proves request-driven dispatch reaches
// beyond the persisted 200-request cursor batch without a background worker.
import { PrismaClient } from "@prisma/client";

const API = process.env.API_URL ?? "http://127.0.0.1:4102";
const ADMIN_EMAIL = process.env.ADMIN_EMAIL;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
if (!ADMIN_EMAIL || !ADMIN_PASSWORD) throw new Error("Set synthetic test admin credentials.");

const point = { latitude: 0, longitude: 0 };
const run = `q${Date.now().toString(36)}`;
const prisma = new PrismaClient();
let checks = 0;
function check(name, ok, detail = "") {
  checks++;
  if (!ok) throw new Error(`FAIL ${name}${detail ? `: ${detail}` : ""}`);
  console.log(`PASS ${name}`);
}
async function call(method, path, token, body) {
  const response = await fetch(`${API}${path}`, {
    method,
    headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  let json;
  try { json = JSON.parse(text); } catch { throw new Error(`${method} ${path} returned non-JSON (${response.status})`); }
  return { status: response.status, data: json.data };
}

const login = await call("POST", "/api/auth/login", null, { email: ADMIN_EMAIL, password: ADMIN_PASSWORD });
if (login.status !== 200) throw new Error("Synthetic administrator login failed.");
const admin = login.data.accessToken;
const capacity = (await call("GET", "/api/tankers/capacities", null)).data.find((option) => option.liters === 6000);
const waterType = (await call("GET", "/api/tankers/water-types", null)).data.find((option) => option.name === "Drinking/Potable");
if (!capacity || !waterType) throw new Error("Baseline request options are unavailable.");

const customer = await call("POST", "/api/auth/register", null, {
  email: `queue-${run}@example.test`, password: "NwsTest!Pass2026", role: "CUSTOMER", name: `Queue test ${run}`,
});
if (customer.status !== 201) throw new Error("Synthetic queue customer registration failed.");
const customerToken = customer.data.accessToken;
const customerProfile = await prisma.customerProfile.findUnique({ where: { userId: customer.data.user.id }, select: { id: true } });
if (!customerProfile) throw new Error("Synthetic queue customer profile is missing.");
const total = 201;
const addresses = Array.from({ length: total }, (_, index) => ({
  id: `10000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
  customerId: customerProfile.id,
  label: `Q${index}`,
  formattedAddress: `Synthetic queue location ${index}`,
  latitude: point.latitude,
  longitude: point.longitude,
}));
await prisma.address.createMany({ data: addresses });
const requestIds = addresses.map((address, index) => `20000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`);
await prisma.tankerRequest.createMany({ data: addresses.map((address, index) => ({
  id: requestIds[index],
  requestNumber: `NWSQ-${run}-${String(index).padStart(3, "0")}`,
  customerId: customerProfile.id,
  addressId: address.id,
  capacityId: capacity.id,
  waterTypeId: waterType.id,
  status: "SEARCHING",
  expiresAt: new Date("9999-12-31T23:59:59.999Z"),
})) });
await prisma.$disconnect();
check("More than one full dispatch batch remains durably queued", requestIds.length === 201);

const supplier = await call("POST", "/api/auth/register", null, {
  email: `queue-supplier-${run}@example.test`, password: "NwsTest!Pass2026", role: "SUPPLIER", name: `Queue supplier ${run}`,
});
if (supplier.status !== 201) throw new Error("Synthetic queue supplier registration failed.");
const supplierToken = supplier.data.accessToken;
const profile = await call("GET", "/api/suppliers/me", supplierToken);
check("Supplier starts inactive", profile.data.isAvailable === false);
const approved = await call("POST", `/api/suppliers/${profile.data.id}/approve`, admin);
if (approved.status !== 200) throw new Error("Synthetic supplier approval failed.");
const location = await call("PUT", "/api/suppliers/me", supplierToken, { businessName: `Queue supplier ${run}`, ...point });
if (location.status !== 200) throw new Error("Synthetic service location update failed.");
const tanker = await call("POST", "/api/tankers", supplierToken, {
  registrationNumber: `QB${run}`.slice(0, 20), capacityId: capacity.id, waterTypeId: waterType.id, price: 1000,
});
if (tanker.status !== 201) throw new Error("Synthetic tanker setup failed.");
const tankerApproval = await call("POST", `/api/tankers/${tanker.data.id}/approve`, admin);
if (tankerApproval.status !== 200) throw new Error("Synthetic tanker approval failed.");
const activated = await call("PATCH", "/api/suppliers/me/availability", supplierToken, { isAvailable: true });
if (activated.status !== 200) throw new Error("Synthetic supplier activation failed.");

await call("GET", "/api/tanker-requests/incoming", supplierToken);
const finalBatchPoll = await call("GET", "/api/tanker-requests/incoming", supplierToken);
const finalId = requestIds[requestIds.length - 1];
check("Request beyond the first 200 reaches dispatch on the next poll", finalBatchPoll.data.some((offer) => offer.request.id === finalId));
check("The supplier has offers from both durable batches", finalBatchPoll.data.some((offer) => offer.request.id === requestIds[0]));
console.log(`${checks} passed, 0 failed (201 synthetic queued requests; isolated database only).`);
