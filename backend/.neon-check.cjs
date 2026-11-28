const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

async function main() {
  const result = await prisma.$queryRaw`
    SELECT current_database() AS db, current_user AS role
  `;
  console.log(JSON.stringify(result));
}

main()
  .catch((e) => {
    console.log("Error name:", e.name || "unknown");
    console.log("Error code:", e.errorCode || e.code || "not provided");
    const message = String(e.message || "");
    console.log("Error message:", message
      .replace(/postgres(ql)?:\/\/[^\s"'`]+/gi, "[REDACTED]")
      .replace(/password=[^\s&]+/gi, "password=[REDACTED]")
      .slice(0, 700));
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
