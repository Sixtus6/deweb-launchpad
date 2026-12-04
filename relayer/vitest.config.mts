import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["test/**/*.test.ts"],
    // Tests must never use a real wallet: blank the key before .env is read
    // (dotenv does not overwrite a variable that is already set). Tests use a stand-in chain.
    env: { RELAYER_PRIVATE_KEY: "" },
  },
});
