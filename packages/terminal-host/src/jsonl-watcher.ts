import { watch, type FSWatcher } from "node:fs";
import { readdir, readFile, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { parseCodexJsonlLine, type CodexJsonlSignal } from "./summarizer.js";

export interface JsonlWatcherOptions {
  root?: string;
  onSignal: (signal: CodexJsonlSignal, file: string) => void;
}

export class JsonlWatcher {
  private watcher?: FSWatcher;
  private readonly offsets = new Map<string, number>();

  constructor(private readonly options: JsonlWatcherOptions) {}

  async start(): Promise<void> {
    const root = this.root;
    await ensureDirectory(root);
    const files = await findJsonlFiles(root);
    for (const file of files) {
      await this.consume(file);
    }
    this.watcher = watch(root, { recursive: true }, async (_event, fileName) => {
      if (!fileName || !fileName.endsWith(".jsonl")) {
        return;
      }
      await this.consume(join(root, fileName.toString()));
    });
  }

  stop(): void {
    this.watcher?.close();
  }

  async consume(file: string): Promise<void> {
    let content: string;
    try {
      content = await readFile(file, "utf8");
    } catch {
      return;
    }

    const previousOffset = this.offsets.get(file) ?? 0;
    const nextContent = content.slice(previousOffset);
    this.offsets.set(file, content.length);

    for (const line of nextContent.split(/\r?\n/)) {
      const signal = parseCodexJsonlLine(line);
      if (signal) {
        this.options.onSignal(signal, file);
      }
    }
  }

  private get root(): string {
    return this.options.root ?? join(homedir(), ".codex", "sessions");
  }
}

async function ensureDirectory(path: string): Promise<void> {
  try {
    const result = await stat(path);
    if (!result.isDirectory()) {
      throw new Error(`${path} is not a directory`);
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return;
    }
    throw error;
  }
}

async function findJsonlFiles(root: string): Promise<string[]> {
  try {
    const entries = await readdir(root, { withFileTypes: true });
    const nested = await Promise.all(
      entries.map(async (entry) => {
        const path = join(root, entry.name);
        if (entry.isDirectory()) {
          return findJsonlFiles(path);
        }
        return entry.isFile() && entry.name.endsWith(".jsonl") ? [path] : [];
      })
    );
    return nested.flat();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return [];
    }
    throw error;
  }
}
