export interface UserStep {
  timestamp: string;
  type: "click" | "input" | "navigation";
  selector?: string;
  label?: string;
  url: string;
}

export interface ConsoleErrorEntry {
  timestamp: string;
  message: string;
  source?: string;
}

export interface NetworkErrorEntry {
  timestamp: string;
  method: string;
  url: string;
  status: number;
  durationMs: number;
}

export interface EnvironmentSnapshot {
  url: string;
  title: string;
  userAgent: string;
  viewport: {
    width: number;
    height: number;
  };
  capturedAt: string;
}

export interface BugReport {
  environment: EnvironmentSnapshot;
  steps: UserStep[];
  consoleErrors: ConsoleErrorEntry[];
  networkErrors: NetworkErrorEntry[];
  screenshotDataUrl?: string;
}
