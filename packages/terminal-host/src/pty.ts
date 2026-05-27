export interface PtyProcess {
  readonly pid: number;
  write(data: string): void;
  resize(cols: number, rows: number): void;
  kill(): void;
  onData(listener: (data: string) => void): void;
  onExit(listener: (event: { exitCode: number; signal?: number }) => void): void;
}

export interface PtySpawner {
  spawn(command: string, args: string[], options: PtySpawnOptions): PtyProcess;
}

export interface PtySpawnOptions {
  cwd: string;
  cols: number;
  rows: number;
  env: NodeJS.ProcessEnv;
}

export async function createNodePtySpawner(): Promise<PtySpawner> {
  const nodePty = (await import("node-pty")) as {
    spawn: (
      command: string,
      args: string[],
      options: {
        cwd: string;
        cols: number;
        rows: number;
        env: NodeJS.ProcessEnv;
        name: string;
      }
    ) => {
      pid: number;
      write(data: string): void;
      resize(cols: number, rows: number): void;
      kill(): void;
      onData(listener: (data: string) => void): void;
      onExit(listener: (event: { exitCode: number; signal?: number }) => void): void;
    };
  };

  return {
    spawn(command, args, options) {
      const child = nodePty.spawn(command, args, {
        cwd: options.cwd,
        cols: options.cols,
        rows: options.rows,
        env: options.env,
        name: "xterm-256color"
      });
      return child;
    }
  };
}
