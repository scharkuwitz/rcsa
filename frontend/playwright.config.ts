import { config } from "dotenv";
import { defineConfig } from "@playwright/test";

// Specs read SEED_PASSWORD, JWT_SECRET and DATABASE_URL (cleanup only) from the repo-root .env.
config({ path: "../.env", quiet: true });

// Everything goes through Caddy on :8080 (`docker compose up -d db caddy`), which forwards to the
// backend and the Next dev server started (or reused) below.
export default defineConfig({
  testDir: "e2e",
  timeout: 30_000,
  use: { baseURL: "http://localhost:8080" },
  webServer: [
    {
      command: "uv run --directory ../backend uvicorn app.main:app --port 8000",
      url: "http://localhost:8000/api/health",
      reuseExistingServer: true,
      timeout: 120_000,
    },
    {
      command: "npm run dev",
      url: "http://localhost:3000/login",
      reuseExistingServer: true,
      timeout: 120_000,
    },
  ],
});
