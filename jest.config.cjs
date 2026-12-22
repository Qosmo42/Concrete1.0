/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: 'node',
  testMatch: ['<rootDir>/tests/**/*.test.[jt]s?(x)'],
  transform: { '^.+\\.[jt]sx?$': 'babel-jest' },
}
