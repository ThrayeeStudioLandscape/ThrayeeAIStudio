import { execFileSync } from "node:child_process";
import process from "node:process";

if (process.platform === "linux") {
  execFileSync("npm", ["rebuild", "better-sqlite3", "--build-from-source"], {
    stdio: "inherit",
    env: { ...process.env, npm_config_build_from_source: "true" },
  });
}
