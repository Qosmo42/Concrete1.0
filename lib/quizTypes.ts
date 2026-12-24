export type QuizMode = "hiragana" | "vocab" | "ai";

export interface Question {
  text: string;
  prompt: string;
  options: string[];
  answer: string;
  explanation: string;
}

export interface KanaItem {
  kana: string;
  rom: string;
}
