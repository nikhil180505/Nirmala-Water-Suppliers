
require("dotenv").config({ path: ".env.production.local" });

const target = process.env.DATABASE_URL_UNPOOLED;

if (!target) {
  console.error("DATABASE_URL_UNPOOLED is missing");
  process.exit(2);
}

process.env.DATABASE_URL = target;

const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

async function main() {
  const result = await prisma.$queryRaw`
    SELECT
      current_database() AS database,
      current_schema() AS schema,
      current_user AS role
  `;

  const hostname = new URL(target).hostname;

  console.log(JSON.stringify({
    endpoint: hostname,
    ...result[0]
  }));
}

main()
  .catch(() => {
    console.error("Read-only target check failed; connection details suppressed.");
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
