export interface ScreenSnapshot {
  text: string;
  rows: number;
  cols: number;
}

export class ScreenBuffer {
  private readonly lines: string[] = [];

  constructor(
    private cols: number,
    private rows: number
  ) {}

  append(data: string): ScreenSnapshot {
    const cleaned = stripAnsi(data).replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    const parts = cleaned.split("\n");

    if (this.lines.length === 0) {
      this.lines.push("");
    }

    for (let index = 0; index < parts.length; index += 1) {
      if (index > 0) {
        this.lines.push("");
      }
      this.lines[this.lines.length - 1] += parts[index];
    }

    while (this.lines.length > this.rows) {
      this.lines.shift();
    }

    return this.snapshot();
  }

  resize(cols: number, rows: number): ScreenSnapshot {
    this.cols = cols;
    this.rows = rows;
    while (this.lines.length > this.rows) {
      this.lines.shift();
    }
    return this.snapshot();
  }

  snapshot(): ScreenSnapshot {
    return {
      text: this.lines.map((line) => line.slice(Math.max(0, line.length - this.cols))).join("\n"),
      rows: this.rows,
      cols: this.cols
    };
  }
}

function stripAnsi(value: string): string {
  return value.replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, "");
}
