# 声分宝·乐谱开发者授权指南

杨树云科技（深圳）有限责任公司维护 VoxSplit Score。当前版本供集成测试，Studio 许可条款为公开测试版草案。以各包附带的许可文本和已签订单为准。

| 选择 | 适用场景 | 许可 |
|---|---|---|
| @voxsplit/score-core | 自建界面，编辑和读写 MusicXML | [Apache-2.0](../packages/core/LICENSE)，无人数门槛 |
| @voxsplit/score-react | 轻量简谱、功能简谱 | [Apache-2.0](../packages/react/LICENSE)，无人数门槛 |
| @voxsplit/score-studio | 完整编辑器、预览、排版与导出 | [Studio 独立源码许可](../packages/studio/LICENSE)，个人自用及开发测试免费 |

## Studio 的月活怎么算？

按 UTC 自然月，对同一产品实际打开编辑器或预览的用户去重。一个人在网页和小程序各打开一次只算一人。注册但从未打开的用户不计。面向公众的个人项目同样计算人数。1,000 人免费，连续两个完整自然月都达到至少 1,001 人后，从第三个月首日零点起有 30 个自然日办理年度授权。已有文件仍可读取和导出。企业服务、OEM、离线统计和无法可靠去重的访客流量另行书面约定。

## 怎样接入统计？

编辑器默认离线运行。未同时设置 productId 和 onUsage 时不会触发统计回调。签名校验和回调均不发起网络请求。不要把用户账号、上报密钥、私钥放进 SDK 配置。宿主仅在满足告知和适用的合法处理条件后启用回调。

```tsx
<Studio initialXml={xml} onClose={close} onSave={save}
  productId="example-app"
  onUsage={async () => {
    const response = await fetch('/internal/score-open', { method: 'POST', credentials: 'same-origin' })
    if (!response.ok) throw Error('Usage recording failed')
  }}
/>
```

回调传入 product、hostname、month。页面可见时触发，重新挂载可重复触发。回调次数不能直接作为 MAU。服务端按自己的产品配置、受信域名、已认证账号和服务器时间计算，拒绝未授权调用，并做好 CSRF 防护和失败重试。示例只演示浏览器接入，实际服务由集成方提供。

[服务端计数示例](../examples/usage.mjs)使用 Node 24 SQLite。所有终端使用相同的产品账号体系和当月稳定的服务器密钥。record 在客户侧保存按产品和月份隔离的 HMAC 假名，仍应作为受保护数据管理。report 只生成合计和域名计数。客户服务端月结后用独立 Bearer 凭据 POST /reports，只提交下列四项。月报确认后按约定保留期调用 purge 清理本地假名。演示站不启用上述回调。

```json
{"product":"example-app","month":"2026-01","mau":2,"domains":{"a.example":1,"b.example":2}}
```

## 离线验签

从授权方通过可信渠道获取并固定公钥 JWK。调用 verifyLicense(token, pinnedJwk, studioUsage(productId, location.hostname))，返回 community、annual、pending、expired、mismatch 或 invalid。仅在 HTTPS 或可信本机环境使用 Web Crypto。域名精确匹配，不含端口，子域名单独登记。证书只证明签发时的声明，离线证书无法反映后续月报或实时撤销。宿主定期刷新授权状态，断网时保留编辑、保存和导出能力。浏览器校验不能替代服务端合同管理。
