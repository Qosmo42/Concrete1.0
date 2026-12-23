import { defineConfig } from 'fapi-cli/config'

export default defineConfig({
  projects: [
    {
      name: 'user-center',
      source: { type: 'file', path: './docs/user-api.yaml' },
      output: { service: 'src/api', mock: 'mocks' },
      request: { client: 'axios', baseURL: '/api', responsePath: 'data' },
      mock: { seedStrategy: 'stable', delay: 120, maxArrayLength: 3 },
      environments: [{ name: 'dev', baseURL: 'http://127.0.0.1:9999' }],
    },
  ],
  ui: { port: 7777, autoOpen: false },
})
