import { AppError } from "../utils/AppError";
import * as addressRepo from "../repositories/address.repository";
import * as customerRepo from "../repositories/customer.repository";

// Keep the same three-address limit in the UI and API. The server check is
// authoritative, so direct API calls cannot bypass the product limit.
export const MAX_ADDRESSES_PER_CUSTOMER = 3;

async function getCustomerOrThrow(userId: string) {
  const customer = await customerRepo.findCustomerByUserId(userId);
  if (!customer) {
    throw AppError.notFound("Customer profile not found.");
  }
  return customer;
}

export async function createAddress(
  userId: string,
  input: {
    label: string;
    formattedAddress: string;
    landmark?: string;
    latitude: number;
    longitude: number;
    locationAccuracyMeters?: number;
    locationCapturedAt?: Date;
    isDefault?: boolean;
    preferredCapacityId?: string | null;
    preferredWaterTypeId?: string | null;
  }
) {
  const customer = await getCustomerOrThrow(userId);

  const existingCount = await addressRepo.countAddressesForCustomer(customer.id);
  if (existingCount >= MAX_ADDRESSES_PER_CUSTOMER) {
    throw AppError.badRequest(`You can save at most ${MAX_ADDRESSES_PER_CUSTOMER} addresses.`);
  }

  // The very first address a customer ever saves becomes their default
  // automatically, so booking always has a sensible address to preselect.
  // After that, isDefault only changes when explicitly requested here or
  // via the dedicated setDefault action.
  const shouldBeDefault = existingCount === 0 || Boolean(input.isDefault);

  if (shouldBeDefault && existingCount > 0) {
    await addressRepo.clearDefaultForCustomer(customer.id);
  }

  return addressRepo.createAddress({
    customerId: customer.id,
    label: input.label,
    formattedAddress: input.formattedAddress,
    landmark: input.landmark,
    latitude: input.latitude,
    longitude: input.longitude,
    isDefault: shouldBeDefault,
    isSaved: true,
    locationAccuracyMeters: input.locationAccuracyMeters,
    locationCapturedAt: input.locationCapturedAt,
    preferredCapacityId: input.preferredCapacityId || null,
    preferredWaterTypeId: input.preferredWaterTypeId || null,
  });
}

// A one-off pin becomes the customer's first saved/default address when their
// account has no delivery address yet. Later one-off pins remain private to the
// request and do not consume the saved-address limit.
export async function createTemporaryAddress(
  userId: string,
  input: {
    label: string;
    formattedAddress: string;
    landmark?: string;
    latitude: number;
    longitude: number;
    locationAccuracyMeters?: number;
    locationCapturedAt?: Date;
  }
) {
  const customer = await getCustomerOrThrow(userId);
  return addressRepo.createTemporaryAddress({
    ...input,
    customerId: customer.id,
  });
}

export async function getMyAddresses(userId: string) {
  const customer = await getCustomerOrThrow(userId);
  return addressRepo.findAddressesByCustomerId(customer.id);
}

// Same 404-for-not-mine pattern used throughout the app: a customer
// probing another customer's address id shouldn't learn it exists.
async function assertOwnsAddress(userId: string, addressId: string) {
  const customer = await getCustomerOrThrow(userId);
  const address = await addressRepo.findAddressById(addressId);
  if (!address || address.customerId !== customer.id || address.isSaved === false) {
    throw AppError.notFound("Address not found.");
  }
  return { customer, address };
}

export async function updateAddress(
  userId: string,
  addressId: string,
  data: Partial<{
    label: string;
    formattedAddress: string;
    landmark: string;
    latitude: number;
    longitude: number;
    locationAccuracyMeters: number;
    locationCapturedAt: Date;
    preferredCapacityId: string | null;
    preferredWaterTypeId: string | null;
  }>
) {
  await assertOwnsAddress(userId, addressId);
  const coordinatesChanged = data.latitude !== undefined || data.longitude !== undefined;
  return addressRepo.updateAddress(addressId, {
    ...data,
    ...(coordinatesChanged
      ? {
          locationAccuracyMeters: data.locationAccuracyMeters ?? null,
          locationCapturedAt: data.locationCapturedAt ?? null,
        }
      : {}),
  });
}

export async function deleteAddress(userId: string, addressId: string) {
  const { customer, address } = await assertOwnsAddress(userId, addressId);
  if (await addressRepo.countAddressesForCustomer(customer.id) <= 1) {
    throw AppError.conflict("Save another delivery location before deleting your only saved address.");
  }
  await addressRepo.deleteAddressById(addressId);

  // If the deleted address was the default and others remain, promote the
  // next most recent one — a customer with saved addresses should always
  // have exactly one default.
  if (address.isDefault) {
    const remaining = await addressRepo.findAddressesByCustomerId(customer.id);
    if (remaining.length > 0) {
      await addressRepo.setDefault(customer.id, remaining[0].id);
    }
  }
}

export async function setDefaultAddress(userId: string, addressId: string) {
  const { customer } = await assertOwnsAddress(userId, addressId);
  await addressRepo.setDefault(customer.id, addressId);
  return addressRepo.findAddressesByCustomerId(customer.id);
}
