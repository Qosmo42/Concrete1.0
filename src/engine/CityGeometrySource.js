// 原始 geometry.json 先列地形、水体、公园和道路，后列楼栋。一次请求，分两次解析。
// 只有能单独解析成完整顶层对象的前缀才允许提前开工，编辑器重排键或美化 JSON 后仍可整包读取。
const BUILDINGS = ',"buildings":[';

function readGround(prefix) {
  try {
    const g = JSON.parse(prefix + '}');
    if (g.terrain && Number.isFinite(g.waterY) && ['waters', 'parks', 'roads'].every((k) => Array.isArray(g[k])) && !('buildings' in g))
      return g;
  } catch {
    // 同名字段可能出现在嵌套对象，交由完整 JSON 解析器校验。
  }
  return null;
}

async function readRemainder(reader, decoder, first, ground) {
  try {
    const chunks = [first];
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      chunks.push(decoder.decode(value, { stream: true }));
    }
    chunks.push(decoder.decode());
    const rest = JSON.parse(chunks.join(''));
    // 保留已标记过广场出入口的道路引用。后半段解析失败时由启动页提供重试。
    for (const key of Object.keys(rest)) {
      if (Object.prototype.hasOwnProperty.call(ground, key)) throw new SyntaxError('地图顶层字段重复 ' + key);
    }
    Object.defineProperties(ground, Object.getOwnPropertyDescriptors(rest));
  } finally {
    reader.releaseLock();
  }
}

export async function readCityGeometry(response, whole = false) {
  if (whole || !response.body?.getReader || typeof TextDecoder !== 'function')
    return { data: await response.json(), complete: Promise.resolve() };

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const parts = [];
  let split = false;
  let scan = true;
  let carry = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      const chunk = carry + decoder.decode(value, { stream: true });
      const index = scan ? chunk.indexOf(BUILDINGS) : -1;
      if (index >= 0) {
        // 只尝试一次。若编辑后的地图在嵌套字段中先出现同名数组，保留全文进行常规解析。
        scan = false;
        const data = readGround(parts.join('') + chunk.slice(0, index));
        if (data) {
          split = true;
          const complete = readRemainder(reader, decoder, '{' + chunk.slice(index + 1), data);
          // 路网构建期间请求可能提前失败，主调用方仍会 await 同一个 Promise。
          complete.catch(() => {});
          return { data, complete };
        }
      }
      const end = scan ? Math.max(0, chunk.length - BUILDINGS.length + 1) : chunk.length;
      parts.push(chunk.slice(0, end));
      carry = chunk.slice(end);
    }
    parts.push(carry, decoder.decode());
    return { data: JSON.parse(parts.join('')), complete: Promise.resolve() };
  } finally {
    if (!split) reader.releaseLock();
  }
}

// 只在明确选择入城、维护检查通过且还需要登录时预取公共地图。取消入城时放弃该请求。
export function createCityDownload(url, request = fetch) {
  let pending;
  return {
    begin(network) {
      if (pending || network?.saveData || ['slow-2g', '2g'].includes(network?.effectiveType) ||
          typeof AbortController !== 'function') return;
      const controller = new AbortController();
      const response = request(url, { priority: 'low', signal: controller.signal }).catch(() => null);
      pending = { controller, response };
    },
    cancel() {
      pending?.controller.abort();
      pending = null;
    },
    async take() {
      const current = pending;
      pending = null;
      if (current) {
        const response = await current.response;
        if (response?.ok) return response;
        current.controller.abort();
      }
      return request(url);
    },
  };
}
