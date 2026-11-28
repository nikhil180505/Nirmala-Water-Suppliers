import { prisma } from "../config/prisma";

export function findPhotosByTankerId(tankerId: string) {
  return prisma.tankerPhoto.findMany({
    where: { tankerId },
    orderBy: { displayOrder: "asc" },
  });
}

export function findPhotoById(id: string) {
  return prisma.tankerPhoto.findUnique({ where: { id } });
}

export function countPhotosForTanker(tankerId: string) {
  return prisma.tankerPhoto.count({ where: { tankerId } });
}

interface NewPhoto {
  tankerId: string;
  photoUrl: string;
  publicId: string;
  displayOrder: number;
  isPrimary: boolean;
}

// Individual creates inside a transaction (rather than createMany) so we
// get each created row — including its generated id — back immediately,
// which the caller needs to return to the client.
export function createPhotos(data: NewPhoto[]) {
  return prisma.$transaction(data.map((d) => prisma.tankerPhoto.create({ data: d })));
}

export function deletePhotoById(id: string) {
  return prisma.tankerPhoto.delete({ where: { id } });
}

export function promotePhotoToPrimary(photoId: string) {
  return prisma.tankerPhoto.update({ where: { id: photoId }, data: { isPrimary: true } });
}

export function setPrimary(tankerId: string, photoId: string) {
  return prisma.$transaction([
    prisma.tankerPhoto.updateMany({ where: { tankerId }, data: { isPrimary: false } }),
    prisma.tankerPhoto.update({ where: { id: photoId }, data: { isPrimary: true } }),
  ]);
}

export function updateDisplayOrders(updates: { id: string; displayOrder: number }[]) {
  return prisma.$transaction(
    updates.map((u) =>
      prisma.tankerPhoto.update({ where: { id: u.id }, data: { displayOrder: u.displayOrder } })
    )
  );
}
