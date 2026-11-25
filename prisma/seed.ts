import "dotenv/config";
import { createPrismaClient } from "../src/lib/db";
import { seed } from "./seed-lib";

async function main() {
  const prisma = createPrismaClient();
  try {
    await seed(prisma);
    console.log("Seed complete.");
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
