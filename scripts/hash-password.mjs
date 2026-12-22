#!/usr/bin/env node
// Gera o hash bcrypt de uma senha de administrador.
// Uso: bun run hash-password   (a senha é lida sem eco no terminal)
import bcrypt from 'bcryptjs'
import { createInterface } from 'node:readline'

const COST = 12
const MIN_LENGTH = 12

function ask(question) {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true })
    rl._writeToOutput = (text) => { if (text.includes(question)) process.stdout.write(text) }
    rl.question(question, (answer) => { rl.close(); process.stdout.write('\n'); resolve(answer) })
  })
}

const password = await ask('Senha: ')
if (password.length < MIN_LENGTH) {
  console.error(`A senha deve ter pelo menos ${MIN_LENGTH} caracteres.`)
  process.exit(1)
}
if (Buffer.byteLength(password) > 72) {
  console.error('A senha deve ter no máximo 72 bytes (limite do bcrypt).')
  process.exit(1)
}
if (password !== await ask('Confirme a senha: ')) {
  console.error('As senhas não conferem.')
  process.exit(1)
}

const hash = await bcrypt.hash(password, COST)
console.log('\nPainel de variáveis (Coolify, Docker, Vercel) — valor sem escape:')
console.log(hash)
console.log('\nArquivo .env / .env.local — cada "$" escapado:')
console.log(hash.replaceAll('$', '\\$'))
