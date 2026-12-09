import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * A new folder for the files a test file creates: databases, and the attachments a fetch keeps. It is kept in memory
 * where the system offers that, as Linux does under /dev/shm: SQLite waits for the disk on every change, these tests
 * make thousands of them, and mutation testing runs them again for every mutant. Elsewhere it is an ordinary temporary
 * folder. The caller removes it.
 */
export function temporaryFolder(name: string): string {
  const memory = "/dev/shm";
  return mkdtempSync(join(existsSync(memory) ? memory : tmpdir(), `work-ledger-${name}-`));
}
