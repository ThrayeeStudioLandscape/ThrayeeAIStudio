import { constants, createReadStream, mkdirSync } from "node:fs";
import { access, copyFile, unlink } from "node:fs/promises";
import path from "node:path";
import type { Readable } from "node:stream";

export interface StorageAdapter {
  putFile(sourcePath: string, key: string): Promise<void>;
  openReadStream(key: string): Readable;
  move(sourceKey: string, destinationKey: string): Promise<void>;
  delete(key: string): Promise<void>;
  check(): Promise<void>;
}

export function createLocalStorageAdapter(storagePath: string): StorageAdapter {
  const root = path.resolve(storagePath);
  mkdirSync(root, { recursive: true });

  const resolveKey = (key: string) => {
    if (!/^[A-Za-z0-9._-]+$/.test(key) || key === "." || key === "..") {
      throw new Error("Invalid storage key.");
    }
    return path.join(root, key);
  };

  const copyExclusive = async (source: string, destination: string) => {
    try {
      await copyFile(source, destination, constants.COPYFILE_EXCL);
    } catch (error) {
      if (!(typeof error === "object" && error !== null && "code" in error && error.code === "EEXIST")) {
        await unlink(destination).catch(() => undefined);
      }
      throw error;
    }
  };

  return {
    async putFile(sourcePath, key) {
      const destination = resolveKey(key);
      await copyExclusive(sourcePath, destination);
      try {
        await unlink(sourcePath);
      } catch (error) {
        await unlink(destination).catch(() => undefined);
        throw error;
      }
    },
    openReadStream(key) {
      return createReadStream(resolveKey(key));
    },
    async move(sourceKey, destinationKey) {
      const source = resolveKey(sourceKey);
      const destination = resolveKey(destinationKey);
      await copyExclusive(source, destination);
      try {
        await unlink(source);
      } catch (error) {
        await unlink(destination).catch(() => undefined);
        throw error;
      }
    },
    async delete(key) {
      try {
        await unlink(resolveKey(key));
      } catch (error) {
        if (!isMissingFile(error)) throw error;
      }
    },
    async check() {
      await access(root, constants.R_OK | constants.W_OK);
    },
  };
}

function isMissingFile(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}
