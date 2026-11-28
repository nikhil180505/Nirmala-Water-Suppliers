import { apiCall } from "./harness.mjs";
import { FixtureTracker } from "./fixture-helper.mjs";

const tracker = new FixtureTracker("debug-addr");
try {
  const reg = await apiCall("POST", "/api/auth/register", {
    name: "Debug Addr Customer",
    phone: "+919876543299",
    password: "Password!2026",
    role: "CUSTOMER",
  });
  if (reg.data?.data?.user?.id) tracker.trackUser(reg.data.data.user.id);
  const token = reg.data?.data?.accessToken;

  const addr = await apiCall("POST", "/api/addresses", {
    label: "Home",
    formattedAddress: "Street 10",
    latitude: 12.9716,
    longitude: 77.5946,
  }, token);
  console.log("Created Addr:", addr.data);

  const update = await apiCall("PUT", `/api/addresses/${addr.data.data.id}`, {
    formattedAddress: "New Street 20",
    latitude: 12.98,
    longitude: 77.6,
  }, token);
  console.log("Updated Addr:", update.data);
  console.log("Latitude:", update.data?.data?.latitude, "typeof:", typeof update.data?.data?.latitude);
  console.log("Longitude:", update.data?.data?.longitude, "typeof:", typeof update.data?.data?.longitude);
} finally {
  await tracker.cleanup();
}
