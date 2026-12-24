"use strict";

const TOKENS = {
  NUMBER: "NUMBER",
  STRING: "STRING",
  IDENT: "IDENT",
  PRINT: "PRINT",
  ASSIGN: "ASSIGN",
  PLUS: "PLUS",
  MINUS: "MINUS",
  STAR: "STAR",
  SLASH: "SLASH",
  LPAREN: "LPAREN",
  RPAREN: "RPAREN",
  SEMI: "SEMI",
  EOF: "EOF",
  ILLEGAL: "ILLEGAL",
};

const KEYWORDS = { print: TOKENS.PRINT };

class Token {
  constructor(type, literal, line) {
    this.type = type;
    this.literal = literal;
    this.line = line;
  }
}

class Lexer {
  constructor(input) {
    this.input = input;
    this.position = 0;
    this.line = 1;
  }

  nextChar() {
    return this.input[this.position] || "";
  }

  readChar() {
    const ch = this.nextChar();
    if (ch === "\n") this.line += 1;
    this.position += 1;
    return ch;
  }

  peekChar() {
    return this.input[this.position] || "";
  }

  skipWhitespace() {
    let ch = this.nextChar();
    while (ch === " " || ch === "\t" || ch === "\r" || ch === "\n") {
      this.readChar();
      ch = this.nextChar();
    }
  }

  readNumber() {
    let literal = "";
    let ch = this.nextChar();
    while (ch >= "0" && ch <= "9") {
      literal += ch;
      this.readChar();
      ch = this.nextChar();
    }
    return new Token(TOKENS.NUMBER, literal, this.line);
  }

  readString() {
    this.readChar(); // opening quote
    let literal = "";
    let ch = this.nextChar();
    while (ch !== '"' && ch !== "") {
      literal += ch;
      this.readChar();
      ch = this.nextChar();
    }
    if (ch === '"') this.readChar(); // closing quote
    return new Token(TOKENS.STRING, literal, this.line);
  }

  readIdent() {
    let literal = "";
    let ch = this.nextChar();
    while ((ch >= "a" && ch <= "z") || (ch >= "A" && ch <= "Z") || ch === "_") {
      literal += ch;
      this.readChar();
      ch = this.nextChar();
    }
    const type = KEYWORDS[literal] || TOKENS.IDENT;
    return new Token(type, literal, this.line);
  }

  nextToken() {
    this.skipWhitespace();
    const ch = this.nextChar();

    if (ch === "") return new Token(TOKENS.EOF, "", this.line);
    if (ch >= "0" && ch <= "9") return this.readNumber();
    if (ch === '"') return this.readString();
    if ((ch >= "a" && ch <= "z") || (ch >= "A" && ch <= "Z") || ch === "_")
      return this.readIdent();

    this.readChar();
    switch (ch) {
      case "=":
        return new Token(TOKENS.ASSIGN, "=", this.line);
      case "+":
        return new Token(TOKENS.PLUS, "+", this.line);
      case "-":
        return new Token(TOKENS.MINUS, "-", this.line);
      case "*":
        return new Token(TOKENS.STAR, "*", this.line);
      case "/":
        return new Token(TOKENS.SLASH, "/", this.line);
      case "(":
        return new Token(TOKENS.LPAREN, "(", this.line);
      case ")":
        return new Token(TOKENS.RPAREN, ")", this.line);
      case ";":
        return new Token(TOKENS.SEMI, ";", this.line);
      default:
        return new Token(TOKENS.ILLEGAL, ch, this.line);
    }
  }

  tokenize() {
    const tokens = [];
    let token = this.nextToken();
    while (token.type !== TOKENS.EOF) {
      tokens.push(token);
      token = this.nextToken();
    }
    tokens.push(token);
    return tokens;
  }
}

module.exports = { Lexer, TOKENS, Token };
