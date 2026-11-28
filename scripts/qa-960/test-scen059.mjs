import { apiCall } from "./harness.mjs";
import { FixtureTracker } from "./fixture-helper.mjs";

const tracker = new FixtureTracker("debug-scen059");
try {
  const reg = await apiCall("POST", "/api/auth/register", {
    name: "Customer Zone A",
    phone: "+919876543291",
    password: "Password!2026",
    role: "CUSTOMER",
  });
  if (reg.data?.data?.user?.id) tracker.trackUser(reg.data.data.user.id);
  const token = reg.data?.data?.accessToken;

  // Fetch valid capacity and water type
  const caps = await apiCall("GET", "/api/tankers/capacities");
  const waterTypes = await apiCall("GET", "/api/tankers/water-types");
  const capacityId = caps.data?.data?.[0]?.id;
  const waterTypeId = waterTypes.data?.data?.[0]?.id;

  // Address A in Bangalore
  const addrA = await apiCall("POST", "/api/addresses", {
    label: "Bangalore Hub",
    formattedAddress: "MG Road, Bangalore",
    latitude: 12.9716,
    longitude: 77.5946,
  }, token);
  const addressIdA = addrA.data?.data?.id;
  if (addressIdA) tracker.trackAddress(addressIdA);

  // Address B in Mumbai
  const addrB = await apiCall("POST", "/api/addresses", {
    label: "Mumbai Hub",
    formattedAddress: "Marine Drive, Mumbai",
    latitude: 18.9256,
    longitude: 72.8242,
  }, token);
  const addressIdB = addrB.data?.data?.id;
  if (addressIdB) tracker.trackAddress(addressIdB);

  const estBangalore = await apiCall("POST", "/api/tanker-requests/estimate", {
    addressId: addressIdA,
    capacityId,
    waterTypeId,
    quantity: 1,
  }, token);
  console.log("Bangalore estimate (should find local tankers):", estBangalore.status, estBangalore.data);

  const estMumbai = await apiCall("POST", "/api/tanker-requests/estimate", {
    addressId: addressIdB,
    capacityId,
    waterTypeId,
    quantity: 1,
  }, token);
  console.log("Mumbai estimate (should find 0 tankers):", estMumbai.status, estMumbai.data);
} finally {
  await tracker.cleanup();
}

