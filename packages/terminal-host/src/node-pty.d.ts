declare module "node-pty" {
  export function spawn(
    command: string,
    args: string[],
    options: {
      cwd: string;
      cols: number;
      rows: number;
      env: NodeJS.ProcessEnv;
      name: string;
    }
  ): {
    pid: number;
    write(data: string): void;
    resize(cols: number, rows: number): void;
    kill(): void;
    onData(listener: (data: string) => void): void;
    onExit(listener: (event: { exitCode: number; signal?: number }) => void): void;
  };
}
