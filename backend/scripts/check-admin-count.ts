// Read-only script to query production admin count without exposing database credentials.
import { prisma } from "../src/config/prisma";

async function main() {
  const count = await prisma.user.count({ where: { role: "ADMIN" } });
  console.log(`ADMIN_COUNT: ${count}`);
  if (count > 0) {
    const admins = await prisma.user.findMany({
      where: { role: "ADMIN" },
      select: { id: true, email: true, createdAt: true },
    });
    console.log("Admin accounts found:", JSON.stringify(admins));
  }
}

main()
  .catch((err) => {
    console.error("Query failed:", err.message);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
