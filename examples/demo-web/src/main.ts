import { http } from './api/http'
import type { UserInfo } from './api/user-center/types'

const out = document.getElementById('out') as HTMLPreElement

function show(label: string, data: unknown) {
  out.textContent = `${label}\n\n${JSON.stringify(data, null, 2)}`
}

/**
 * 示例页直接使用生成的 http 实例发请求，不耦合具体端点名——
 * 重新 gen 后无论文档端点如何变化，本页始终可编译运行。
 */
document.getElementById('btn-user')!.addEventListener('click', async () => {
  const user = await http.get<UserInfo>('/users/42', { params: { with_roles: true } })
  show('GET /api/users/42 响应（mock 命中时 header 带 x-fapi-mock）', user)
})

document.getElementById('btn-list')!.addEventListener('click', async () => {
  const list = await http.get('/users', { params: { page: 1, size: 20 } })
  show('GET /api/users 响应', list)
})
