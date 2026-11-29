import "dotenv/config";
import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "postgresql",
  out: "./drizzle",
  dbCredentials: { url: process.env.DATABASE_URL! },
  schema: ["./src/lib/schema.ts", "./src/lib/auth-schema.ts"],
  casing: "snake_case",
});
