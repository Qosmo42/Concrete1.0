// 保持生产包的 URL 和跨域行为，只把本次构建的静态文件映射到隔离的本机服务。
// 禁止测试悄悄读到线上旧版资源，或因网络响应波动污染计时。
export async function routeLocalAssets(page, origin, countRequest) {
  await page.route('**/*', async (route) => {
    const u = new URL(route.request().url());
    countRequest?.(u.pathname);
    if (u.origin === origin) return route.continue();
    if (!/^\/(public|dist)\//.test(u.pathname)) return route.abort();
    const response = await page.request.get(origin + u.pathname + u.search, { maxRedirects: 0 });
    return route.fulfill({ response, headers: { ...response.headers(), 'access-control-allow-origin': '*' } });
  });
}
