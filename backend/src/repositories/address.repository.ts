import { prisma } from "../config/prisma";

interface NewAddress {
  customerId: string;
  label: string;
  formattedAddress: string;
  landmark?: string;
  latitude: number;
  longitude: number;
  isDefault: boolean;
  isSaved: boolean;
  locationAccuracyMeters?: number;
  locationCapturedAt?: Date;
  preferredCapacityId?: string | null;
  preferredWaterTypeId?: string | null;
}

const addressInclude = {
  preferredCapacity: true,
  preferredWaterType: true,
};

export function createAddress(data: NewAddress) {
  return prisma.address.create({ data, include: addressInclude });
}

/** Keep the first delivery pin as the customer's required saved address. */
export function createTemporaryAddress(data: Omit<NewAddress, "isDefault" | "isSaved">) {
  return prisma.$transaction(async (tx) => {
    // Serialize first-address creation per customer so two concurrent bookings
    // cannot both miss the empty address book.
    await tx.$queryRaw`SELECT 1 AS locked FROM (SELECT pg_advisory_xact_lock(741205, hashtext(${data.customerId})) AS lock) AS customer_address_lock`;
    const savedCount = await tx.address.count({ where: { customerId: data.customerId, isSaved: true } });
    const keepAsDefault = savedCount === 0;
    return tx.address.create({
      data: {
        ...data,
        isSaved: keepAsDefault,
        isDefault: keepAsDefault,
      },
    });
  }, { maxWait: 5000, timeout: 15000 });
}

export function findAddressesByCustomerId(customerId: string) {
  return prisma.address.findMany({
    where: { customerId, isSaved: true },
    include: addressInclude,
    orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
  });
}

export function findAddressById(id: string) {
  return prisma.address.findUnique({ where: { id }, include: addressInclude });
}

export function findAddressWithCustomer(id: string, userId: string) {
  return prisma.address.findFirst({
    where: { id, customer: { userId } },
    include: { customer: true, ...addressInclude },
  });
}

export function countAddressesForCustomer(customerId: string) {
  return prisma.address.count({ where: { customerId, isSaved: true } });
}

export function updateAddress(
  id: string,
  data: Partial<{
    label: string;
    formattedAddress: string;
    landmark: string | null;
    latitude: number;
    longitude: number;
    locationAccuracyMeters: number | null;
    locationCapturedAt: Date | null;
    preferredCapacityId: string | null;
    preferredWaterTypeId: string | null;
  }>
) {
  const { locationAccuracyMeters, locationCapturedAt, ...safeData } = data as any;
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 AS locked FROM (SELECT pg_advisory_xact_lock(741205, hashtext(${id}))) AS address_lock`;
    return tx.address.update({ where: { id }, data: safeData, include: addressInclude });
  });
}

export function deleteAddressById(id: string) {
  return prisma.address.delete({ where: { id } });
}

export function clearDefaultForCustomer(customerId: string) {
  return prisma.address.updateMany({ where: { customerId }, data: { isDefault: false } });
}

export function setDefault(customerId: string, addressId: string) {
  return prisma.$transaction([
    prisma.address.updateMany({ where: { customerId }, data: { isDefault: false } }),
    prisma.address.update({ where: { id: addressId }, data: { isDefault: true } }),
  ]);
}
