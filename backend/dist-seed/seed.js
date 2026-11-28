"use strict";
// Seeds the initial 6000 L and drinking-water lookup values.
// Admin can add/deactivate additional values. Existing rows are never deleted.
//
// Run with: npx prisma db seed
Object.defineProperty(exports, "__esModule", { value: true });
const client_1 = require("@prisma/client");
const prisma = new client_1.PrismaClient();
async function main() {
    const capacities = [
        { label: "6000 L", liters: 6000, displayOrder: 1 },
    ];
    for (const c of capacities) {
        await prisma.tankerCapacity.upsert({
            where: { label: c.label },
            update: { isActive: true, displayOrder: c.displayOrder },
            create: c,
        });
    }
    const waterTypes = [
        { name: "Drinking/Potable", displayOrder: 1 },
    ];
    for (const w of waterTypes) {
        await prisma.waterType.upsert({
            where: { name: w.name },
            update: { isActive: true, displayOrder: w.displayOrder },
            create: w,
        });
    }
    console.log("Seed complete: tanker capacities and water types.");
}
main()
    .catch((e) => {
    console.error(e);
    process.exit(1);
})
    .finally(async () => {
    await prisma.$disconnect();
});
