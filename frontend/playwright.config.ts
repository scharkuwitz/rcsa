import { defineConfig } from "@playwright/test";

// Runs in the frontend-test container (`docker compose run --rm frontend-test`) against the full
// stack behind Caddy. Specs read BASE_URL, SEED_PASSWORD, JWT_SECRET and DATABASE_URL (cleanup).
export default defineConfig({
  testDir: "e2e",
  timeout: 30_000,
  use: { baseURL: process.env.BASE_URL },
});
