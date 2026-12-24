"use strict";

const { Token } = require("./lexer");

class Parser {
  constructor(tokens) {
    this.tokens = tokens;
    this.pos = 0;
 }

  currentToken() {
    return this.tokens[this.pos];
  }

  peekToken() {
    return this.tokens[this.pos + 1];
  }

  eat(type) {
    if (this.currentToken().type === type) {
      const tok = this.currentToken();
      this.pos += 1;
      return tok;
    }
    throw new Error(`Expected ${type}, got ${this.currentToken().type} (${this.currentToken().literal})`);
  }

  parse() {
    const statements = [];
    while (this.currentToken().type !== Token.EOF) {
      statements.push(this.parseStatement());
    }
    return statements;
  }

  parseStatement() {
    const tok = this.currentToken();
    if (tok.type === Token.PRINT) {
      return this.parsePrintStatement();
    }
    if (tok.type === Token.IDENT) {
      return this.parseAssignment();
    }
    throw new Error(`Unexpected token ${tok.type} at line ${tok.line}`);
  }

  parsePrintStatement() {
    this.eat(Token.PRINT);
    this.eat(Token.LPAREN);
    const expr = this.parseExpression();
    this.eat(Token.RPAREN);
    this.eat(Token.SEMI);
    return { type: "print", expression: expr };
  }

  parseAssignment() {
    const name = this.eat(Token.IDENT).literal;
    this.eat(Token.ASSIGN);
    const value = this.parseExpression();
    this.eat(Token.SEMI);
    return { type: "assign", name, value };
  }

  parseExpression() {
    return this.parseTerm();
  }

  parseTerm() {
    let node = this.parseFactor();

    while (
      this.currentToken().type === Token.PLUS ||
      this.currentToken().type === Token.MINUS
    ) {
      const op = this.currentToken().type;
      this.eat(op);
      const right = this.parseFactor();
      node = { type: "binary", operator: op, left: node, right };
    }
    return node;
  }

  parseFactor() {
    let node = this.parsePower();

    while (this.currentToken().type === Token.STAR || this.currentToken().type === Token.SLASH) {
      const op = this.currentToken().type;
      this.eat(op);
      const right = this.parsePower();
      node = { type: "binary", operator: op, left: node, right };
    }
    return node;
  }

  parsePower() {
    let node = this.parsePrimary();

    while (this.currentToken().type === Token.POWER) {
      this.eat(Token.POWER);
      const right = this.parsePrimary();
      node = { type: "binary", operator: "**", left: node, right };
    }
    return node;
  }

  parsePrimary() {
    const tok = this.currentToken();
    if (tok.type === Token.NUMBER) {
      this.eat(Token.NUMBER);
      return { type: "number", value: parseInt(tok.literal, 10) };
    }
    if (tok.type === Token.IDENT) {
      this.eat(Token.IDENT);
      return { type: "ident", name: tok.literal };
    }
    if (tok.type === Token.LPAREN) {
      this.eat(Token.LPAREN);
      const expr = this.parseExpression();
      this.eat(Token.RPAREN);
      return expr;
    }
    throw new Error(`Unexpected token in primary: ${tok.type} (${tok.literal})`);
  }
}

module.exports = { Parser, Token };
