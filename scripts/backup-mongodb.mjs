import { execFile } from "node:child_process";
import { createReadStream } from "node:fs";
import { mkdir, mkdtemp, readFile, rename, rm, rmdir, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv, promisify } from "node:util";
import { createGunzip } from "node:zlib";

const run = promisify(execFile);
const root = fileURLToPath(new URL("../", import.meta.url));
const args = process.argv.slice(2);
const production = args[0] === "--production";

async function backup() {
  if (args.length > Number(production)) {
    throw new Error("Usage: pnpm backup:db [--production]");
  }

  const env = await readFile(join(root, "api", ".env"), "utf8");
  const commented = env.split(/\r?\n/).filter((line) => /^\s*#\s*NEW_DB_URL\s*=/.test(line));
  if (production && commented.length !== 1) {
    throw new Error("Expected exactly one commented NEW_DB_URL in api/.env for production.");
  }
  const uri = production
    ? parseEnv(commented[0].replace(/^\s*#\s*/, "")).NEW_DB_URL
    : parseEnv(env).NEW_DB_URL;
  if (!uri || !/^mongodb(?:\+srv)?:\/\/[^/?]+\/[^/?#]+(?:\?|$)/.test(uri)) {
    throw new Error("NEW_DB_URL must be a MongoDB connection string with an explicit database name.");
  }

  const directory = join(root, "backups", "mongodb");
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const scratch = await mkdtemp(join(directory, ".incomplete-"));
  const configDir = await mkdtemp(join(tmpdir(), "jewelbox-mongodump-"));
  const config = join(configDir, "connection.yaml");
  const partial = join(scratch, "dump.archive.gz");
  try {
    await writeFile(config, JSON.stringify({ uri }), { mode: 0o600 });
    try {
      await run("mongodump", ["--config", config, "--gzip", "--archive=" + partial], { windowsHide: true });
    } catch (error) {
      if (error.code === "ENOENT") throw new Error("Install MongoDB Database Tools and put mongodump on PATH.");
      const diagnostic = error.stderr ?? "";
      const reason = /cannot unmarshal|failed to (read|parse).*config/i.test(diagnostic)
        ? " Could not read the temporary MongoDB tools configuration."
        : /tls|x509|certificate/i.test(diagnostic)
        ? " MongoDB TLS negotiation failed."
        : /lookup|dns|srv record/i.test(diagnostic)
        ? " MongoDB DNS discovery failed."
        : /auth|unauthorized/i.test(diagnostic)
        ? " Check MongoDB credentials and read permissions."
        : /server selection|lookup|timeout|network|connection/i.test(diagnostic)
          ? " Check network access and the MongoDB IP allowlist."
          : "";
      throw new Error("mongodump failed." + reason);
    }

    // Read the full gzip stream so truncated or corrupt output never becomes a finished backup.
    const size = (await stat(partial)).size;
    let bytes = 0;
    for await (const chunk of createReadStream(partial).pipe(createGunzip())) bytes += chunk.length;
    if (bytes === 0) throw new Error("The backup archive is empty.");

    const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
    const name = (production ? "production" : "configured") + "-" + timestamp + "-" + scratch.slice(-6) + ".archive.gz";
    await rename(partial, join(directory, name));
    console.log("Backup saved and gzip integrity checked: backups/mongodb/" + name + " (" + size + " bytes)");
  } finally {
    await Promise.all([rm(config, { force: true }), rm(partial, { force: true })]);
    await Promise.all([rmdir(configDir), rmdir(scratch)]);
  }
}

backup().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
