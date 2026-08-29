import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL(".", import.meta.url));
const psyflow = fileURLToPath(new URL("../psyflow-web/src/index.ts", import.meta.url));

export default {
  root,
  resolve: { alias: { "psyflow-web": psyflow } },
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "jsdom"
  }
};

