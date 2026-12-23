/**
 * Cloudbase 接入助手（微应用侧）。
 *
 * 本文件只封装初始化、微应用 OpenID 会话、209 重放与 ACL 模板，**不包含任何凭据**——
 * 初始化三值来自"创建回执"或上下文 `<cloudbase-env>` 段（平台实例级常量），由生成代码
 * 直接写入调用参数，不做运行时注入或占位符替换。
 *
 * **多微应用隔离**：所有微应用共用同一个 Parse `applicationId`，因此共用同一组
 * 持久化键。本文件在 `initCloud` 里把 Parse 的存储后端换成「sessionStorage + 按
 * appId 命名空间」，两道隔离分别挡住：
 * - 跨 tab 串号：localStorage 跨 tab 共享，同一浏览器并排开两个微应用会互相覆盖身份；
 * - 同 tab 串号：从微应用 A 跳到 B 时 sessionStorage 延续，B 会读到 A 的 currentUser。
 * 退出同样按微应用隔离（`logoutCloud`），A 退出不影响同 tab 的 B。
 *
 * 引入方式（整文件复制进项目 `src/lib/`，**不要改写**）：
 * - 构建形态（Vite 等，默认）：package.json 固定 `"parse": "5.3.0"`，首行必须是
 *   `import Parse from 'parse/dist/parse.min.js'`——指向官方预构建的浏览器 UMD 包。
 *   **不要写 `import Parse from 'parse'`**：裸包名解析到 `index.js → lib/browser/`，
 *   其 `EventEmitter.js` 里是 `require('events').EventEmitter`，浏览器构建时 Vite 把
 *   `events` 外部化成空对象，`EventEmitter` 变成 undefined，运行期
 *   `Parse.initialize` → `new LiveQueryClient` → `new EventEmitter` 抛
 *   `X is not a constructor`。UMD 包自带事件实现，不依赖任何 Node 内置模块。
 * - 纯静态形态（无构建）：同样用 `parse.min.js`，把首行换成
 *   `const Parse = window.Parse;` 即可，其余不变，`<script>` 顺序为
 *   `parse.min.js` → `parse-sdk.js` → 业务脚本。
 *
 * 用法（业务代码只依赖本文件的导出）：
 *   import { initCloud, loginCloud, logoutCloud, withSession, applyACL, currentOpenId } from './lib/parse-sdk.js';
 *   initCloud({ serverURL: '<init.serverURL>', applicationId: '<init.applicationId>', javascriptKey: '<init.javascriptKey>' });
 *   // 三值取自创建回执的 init 或上下文 <cloudbase-env> 段，两者同源。
 *   await loginCloud();
 *
 * **鉴权模型边界（重要）**：本文件出现的 `clientId` / `realm` / `/prod-api` 前缀 /
 * `Authorization: Bearer` 全部是**云数据通道（Parse）专用**的网关模型。平台的标准
 * 数据 API 是另一套**互不通用**的模型——`X-Scj-Token` 每次调用现签、SDK 按运行页
 * hostname 自动寻址到 49088，不认这里的任何头与前缀。把本文件的网关代码搬到标准
 * 数据 API 上，运行期只会得到 `{"code":400001,"msg":"令牌不能为空"}`，补任何 token
 * 都无效。对接标准数据 API 请走 app-packager 的 `data-api-integration.md`。
 */
const Parse = window.Parse;

let initialized = false;
let sessionPromise = null;
let gatewayHeadersPromise = null;
let gatewayHeaders = {};
let restControllerPatched = false;
let platformApiPrefix = '';
/** auth-info 命中过的前缀；换票直接复用它，不再逐个试探。 */
let resolvedApiPrefix = '';

/**
 * 微应用命名空间键前缀。
 *
 * Parse 自己还会在键名前拼 `Parse/<applicationId>/`，所以最终形态是
 * `cbx@<appId>/Parse/cloudbase/currentUser`——前半段区分微应用，后半段是 Parse 的原生键。
 * 这里刻意**不用** `Parse/` 开头，否则会出现 `Parse/cloudbase@…/Parse/cloudbase/…`
 * 双重前缀，排查时看不出哪段是微应用隔离、哪段是 Parse 原生。
 */
const PERSIST_PREFIX = 'cbx';

/**
 * 发布态 `/apps/{appId}/`、历史版本态 `/releases/{appId}/` 的 appId——**URL 直接给得出**。
 * 预览态 URL 里只有回执 ID，这里返回空串，交给 `resolveKnownAppId()` 查缓存。
 */
function currentAppId() {
  const m = (window.location.pathname || '').match(
    /\/(?:apps|releases)\/([0-9a-fA-F-]{36})(?:\/|$)/
  );
  return m ? m[1] : '';
}

/** 预览态 `/previews/{previewReceiptId}/` 的回执 ID；非预览态返回空串。 */
function previewReceiptId() {
  const m = (window.location.pathname || '').match(/\/previews\/([0-9a-fA-F-]{36})(?:\/|$)/);
  return m ? m[1] : '';
}

/** 预览回执 → appId 的中转缓存键（回执恒定，第一次从 open-id 得知后记住）。 */
const PREVIEW_APP_ID_KEY = 'IDATA-cloudbase-appId';

/**
 * 同步可得的 appId：发布态直接取 URL；预览态查上次 open-id 回传后记下的值。
 *
 * 拿不到就返回空串——此时**绝不能**调用任何 Parse API：未装存储后端时
 * `Parse.User.current()` 会去读共享的 localStorage，正是串号根源。
 */
function resolveKnownAppId() {
  const direct = currentAppId();
  if (direct) return direct;
  const receipt = previewReceiptId();
  if (!receipt) return '';
  try {
    return sessionStorage.getItem(`${PREVIEW_APP_ID_KEY}:${receipt}`) || '';
  } catch (e) {
    return '';
  }
}

/** 记住预览回执对应的 appId（open-id 返回后调用），供本页刷新时同步命中。 */
function rememberPreviewAppId(appId) {
  const receipt = previewReceiptId();
  if (!receipt || !appId) return;
  try {
    sessionStorage.setItem(`${PREVIEW_APP_ID_KEY}:${receipt}`, appId);
  } catch (e) {
    // 记不住只会让下次刷新多打一次 open-id，不影响正确性
  }
}

/**
 * 把 Parse 的持久化后端换成「sessionStorage + 按 appId 命名空间」。
 *
 * 两道隔离缺一不可，因为所有微应用共用同一个 `applicationId`：
 *
 * 1. **localStorage → sessionStorage**（按 tab 隔离）。localStorage 跨 tab 共享，
 *    同一浏览器并排开两个微应用会互相覆盖身份。
 * 2. **键名加 appId 命名空间**（按微应用隔离）。只做第 1 步不够：同一个 tab 里
 *    从微应用 A 跳到微应用 B 时 sessionStorage 是延续的，`Parse/cloudbase/currentUser`
 *    仍然存着 A 的身份，B 会把它读成自己的。
 *
 * 顺带消除刷新时的陈旧会话：上一轮残留的 `currentUser` 带着已失效的 `sessionToken`，
 * 首个数据请求就会 209。按应用分键后，换页面不会把旧会话带过来。
 *
 * **appId 未知时用 `no-app` 兜底，且此时不得有任何 Parse 读写**：预览态首次加载
 * 的 URL 里没有 appId，要等 open-id 接口回传（服务端按回执反查）。这段窗口里若调用
 * `Parse.User.current()`，Parse 会退回去读共享的 `localStorage`——正是要挡的串号路径。
 * `loginCloud()` 因此把 open-id 排在任何 Parse 调用之前，拿到 appId 后再重装一次本函数。
 *
 * `getAllKeys` 是同步 StorageController 的必需方法（异步实现才用 `getAllKeysAsync`）。
 */
function useNamespacedSessionStorage() {
  const scope = resolveKnownAppId() || 'no-app';
  const prefix = `${PERSIST_PREFIX}@${scope}/`;
  Parse.CoreManager.setStorageController({
    getItem: (key) => sessionStorage.getItem(prefix + key),
    setItem: (key, value) => sessionStorage.setItem(prefix + key, value),
    removeItem: (key) => sessionStorage.removeItem(prefix + key),
    getAllKeys: () => {
      const keys = [];
      for (let i = 0; i < sessionStorage.length; i += 1) {
        const key = sessionStorage.key(i);
        // 只暴露本微应用的键，否则 A 的键会出现在 B 的 getAllKeys 里
        if (key && key.startsWith(prefix)) keys.push(key.slice(prefix.length));
      }
      return keys;
    }
  });
}

/**
 * @param {{serverURL: string, applicationId: string, javascriptKey: string,
 *          platformApiPrefix?: string}} init 平台实例级常量：创建回执的 data.init 或上下文
 *          `<cloudbase-env>` 段三值，两者同源
 */
let initOptions = null;

function initCloud(init) {
  initOptions = init || initOptions;
  if (!init || !init.serverURL || !init.applicationId || !init.javascriptKey) {
    throw new Error('缺少云开发初始化参数（应来自创建回执或上下文 <cloudbase-env> 段）');
  }
  Parse.initialize(init.applicationId, init.javascriptKey);
  Parse.serverURL = init.serverURL;
  // 必须在任何 Parse 读写之前完成：currentUser 的落盘/恢复都走这个后端。
  // 预览态此刻可能还不知道 appId（URL 里只有回执 ID），先按 no-app 装上占位；
  // loginCloud() 拿到 open-id 回传的 appId 后会**重装**，把会话落到正确槽位。
  // 在这之前不得读写任何 Parse 数据——no-app 槽位不属于任何具体应用。
  useNamespacedSessionStorage();
  // 可选：显式指定平台 API 前缀（默认自动推导，见 platformApiPrefixes）
  platformApiPrefix = init.platformApiPrefix || '';
  initialized = true;
}

function isInitialized() {
  return initialized;
}

/**
 * 平台 API 前缀候选（按顺序试探，取第一个 `auth-info/detail` 返回 2xx 的）。
 *
 * 微应用拿不到平台前缀，只能推：
 * - 平台回执的 `serverURL` 可能带路由前缀，例如 `/prod-api/<前缀>/api/cloudbase/v1`，平台接口在
 *   `/prod-api/auth/...`，二者共享**首段** `/prod-api`（= 平台 `VITE_API_PREFIX`）；
 * - 但 `serverURL` 也可能是不带平台前缀的 `/api/cloudbase/v1`（此时首段 `/api` 不是
 *   平台前缀），故以 `/prod-api` 兜底；
 * - `initCloud({ platformApiPrefix })` 可显式指定，排最前。
 *
 * **不要**把 `serverURL` 里 `/api/cloudbase/v1` 之前的全部前缀拼进去：那是服务端
 * 自己的路由前缀，平台侧没有同名接口，拼上去必然 401。
 *
 * **仅限云数据通道**：`/prod-api` 是平台自身的 Web 网关前缀（`VITE_API_PREFIX`），
 * 只对 `/auth/**` 这类平台接口有意义。它**不是**标准数据
 * API 的地址组成部分——标准数据 API 由 scj-sdk 按运行页 hostname 解析到 49088 端口，
 * 连 `baseUrl` 都不该传，更不能拼 `/prod-api`。
 */
function platformApiPrefixes(override) {
  const candidates = [];
  if (override) candidates.push(override.replace(/\/$/, ''));
  const first = (Parse.serverURL || '').match(/^\/[^/]+/)?.[0];
  if (first) candidates.push(first);
  candidates.push('/prod-api');
  return [...new Set(candidates)];
}

/**
 * 把 `auth-info/detail` 给出的租户标识写到 sessionStorage。
 *
 * 只写非空值：`clientId`/`realm` 缺失时保留已有值，不要用空串把之前写好的覆盖掉。
 * 这两个键与登录态无关，落盘后同 tab 刷新时 `restoreGatewayHeaders()` 可直接复用，
 * 不必再打一次 `auth-info`。
 *
 * **仅限云数据通道**：`clientId` / `realm` 是平台 Web 网关（isafe-gateway）的租户头，
 * 只用于本文件的 Parse 请求。标准数据 API 不认识它们——那边只认 `X-Scj-Token`，
 * 且三要素（appId/appKey/appSecret）就写在 `api.config.js` 里。**不要**把这两个值
 * 抄进 `api.config.js`，也不要往 invoke 请求上挂 `X-Client-Id` / `Realm`。
 */
function persistTenantKeys(auth) {
  try {
    if (auth.clientId) sessionStorage.setItem(CLIENT_ID_KEY, auth.clientId);
    if (auth.realm) {
      sessionStorage.setItem(REALM_KEY, auth.realm);
      sessionStorage.setItem(PLAIN_REALM_KEY, auth.realm);
    }
  } catch (e) {
    // sessionStorage 不可用（隐私模式/配额满）不阻断主流程：这些键只服务于跨页跳转
  }
}

/**
 * 按平台网关约定组装网关头。
 *
 * 两个值必须**运行时取**，不能依赖 sessionStorage 的任何具体键名。因此先调平台既有
 * 的**免鉴权**接口 `GET <平台前缀>/auth/auth-info/detail`，直接拿 `{clientId, realm,
 * fCode, ...}`。缺 client_id 就去调 open-id 的话，网关会
 * 先返回 `401 {"code":400001,"msg":"客户端不能为空"}`，根本到不了业务代码。
 *
 * token 读 `sessionStorage['IDATA-token']`（平台常量 `TOKEN_KEY`），每次重建头时
 * 现读，登录回跳换到新 token 后无需额外刷新。
 */
/**
 * 构建平台网关鉴权头（client_id / X-Client-Id / realm / Authorization 等），
 * 供 Parse SDK 之外的直连 fetch 复用（如 MCP 桥接调用）——网关对这些请求
 * 同样要求携带该组头，缺失时网关直接 401。
 */
function cloudGatewayHeaders() {
  if (gatewayHeadersPromise) return gatewayHeadersPromise;
  gatewayHeadersPromise = (async () => {
    let auth = null;
    for (const prefix of platformApiPrefixes(platformApiPrefix)) {
      try {
        const resp = await fetch(`${prefix}/auth/auth-info/detail`, {
          credentials: 'include'
        });
        if (!resp.ok) continue;
        const body = await resp.json();
        if (body && body.data && body.data.clientId) {
          auth = body.data;
          resolvedApiPrefix = prefix;
          break;
        }
      } catch (e) {
        // 该前缀不可用，试下一个
      }
    }
    if (!auth) throw new Error('获取平台认证基础参数失败（client_id 为空，会被网关拒绝）');
    // client-id / realm 与登录态无关，拿到就落盘：跳到平台其它页面时要用
    persistTenantKeys(auth);
    const token = sessionStorage.getItem(TOKEN_KEY) || '';
    gatewayHeaders = {
      client_id: auth.clientId,
      'X-Client-Id': auth.clientId,
      realm: auth.realm || '',
      'X-Idata-Scj-Host': window.location.hostname,
      'X-Idata-Scj-Schema': window.location.protocol.replace(':', '')
    };
    if (token) gatewayHeaders.Authorization = `Bearer ${token}`;
    return gatewayHeaders;
  })();
  return gatewayHeadersPromise;
}

/**
 * 只用 sessionStorage 里已有的租户标识重建网关头，**不发起任何网络请求**。
 *
 * 同 tab 刷新时 `IDATA-client-id` / `IDATA-realm` / `IDATA-token` 都还在（上一轮
 * `persistTenantKeys` 与换票写下的），直接据此重建即可，不必为拿 client_id 再打一次
 * `auth-info`。缺 client_id 时返回 null，调用方退回 `cloudGatewayHeaders()` 走网络。
 */
function restoreGatewayHeaders() {
  let clientId = '';
  let realm = '';
  let token = '';
  try {
    clientId = sessionStorage.getItem(CLIENT_ID_KEY) || '';
    realm = sessionStorage.getItem(REALM_KEY) || '';
    token = sessionStorage.getItem(TOKEN_KEY) || '';
  } catch (e) {
    return null;
  }
  if (!clientId) return null;
  gatewayHeaders = {
    client_id: clientId,
    'X-Client-Id': clientId,
    realm,
    'X-Idata-Scj-Host': window.location.hostname,
    'X-Idata-Scj-Schema': window.location.protocol.replace(':', '')
  };
  if (token) gatewayHeaders.Authorization = `Bearer ${token}`;
  gatewayHeadersPromise = Promise.resolve(gatewayHeaders);
  return gatewayHeaders;
}

function installParseGatewayHeaders() {
  if (restControllerPatched) return;
  const rest = Parse.CoreManager.getRESTController();
  const originalAjax = rest.ajax;
  rest.ajax = (method, url, data, headers, options) =>
    originalAjax.call(rest, method, url, data, { ...(headers || {}), ...gatewayHeaders }, options);
  restControllerPatched = true;
}

/**
 * 平台 sessionStorage 键名，与平台前端常量一一对应
 * （`frontend/src/constant/user.ts`）。换票后必须**全部**落下来：
 * 微应用页跳到平台其它页面时，那些页面按这些键判断登录态与租户，
 * 少写一个就会表现为"已登录却拿不到用户信息/被踢回登录页"。
 *
 * `realm`（不带前缀）是部分旧页面写法，当前平台是 `IDATA-realm`；
 * 两套都写，避免下游页面读取口径不一致。
 */
const TOKEN_KEY = 'IDATA-token';
const ID_TOKEN_KEY = 'IDATA-ID-token';
const CLIENT_ID_KEY = 'IDATA-client-id';
const REALM_KEY = 'IDATA-realm';
const PLAIN_REALM_KEY = 'realm';
/** 微应用 OpenID 缓存键前缀（实际键名带 `:<appId>` 后缀，见 `openIdCacheKey`）。 */
const OPEN_ID_KEY = 'IDATA-cloudbase-openId';

/**
 * openId 缓存键：按 appId 分槽位，appId 未知时（本地联调）退化为裸键。
 *
 * `reuseCurrentUser` / `resolveOpenId` / `logoutCloud` 必须共用一个取值口径，
 * 否则一处按裸键读、另一处按带后缀的键写，缓存永远命不中。
 */
function openIdCacheKey(appId) {
  return appId ? `${OPEN_ID_KEY}:${appId}` : OPEN_ID_KEY;
}

/**
 * 复用本微应用已有的 Parse 会话。
 *
 * `currentUser` 本身已经按 appId 分键存放（见 useNamespacedSessionStorage），
 * 所以这里读到的必然是**本应用**的会话，不会读到别的微应用的。
 * 仍要求 openId 缓存与之吻合：缓存缺失说明这是本应用首次加载，走正常登录流程
 * 把 openId 重新取一次（服务端派生值恒定，结果一致）。
 */
function reuseCurrentUser() {
  // 前置条件：调用方已确认 appId 可知（命名空间不是 no-app），否则读到的会话
  // 可能属于别的微应用。
  const appId = resolveKnownAppId();
  if (!appId) return null;
  const user = Parse.User.current();
  if (!user) return null;
  const authData = user.get('authData') || {};
  const id = authData.anonymous && authData.anonymous.id;
  if (!id) return null;
  let cached = null;
  try {
    cached = sessionStorage.getItem(openIdCacheKey(appId));
  } catch (e) {
    return null;
  }
  return cached && cached === id ? user : null;
}

/** 回跳换票的三种结果：没带 code / 换票成功 / 带了 code 但换票失败。 */
const SSO_NO_CODE = 'no-code';
const SSO_EXCHANGED = 'exchanged';
const SSO_EXCHANGE_FAILED = 'exchange-failed';

/* 「换票失败」的重试预算：同一 tab 两分钟内允许失败 2 次，第 3 次才判成配置问题。
 * 没有这个预算，code 过期就会变成无限「跳 SSO → 回跳 → 再跳」的循环；有了它，
 * 一次偶发失败（旧 code、多标签抢 code）能自愈，真配置错误仍然报出来。 */
const EXCHANGE_MISS_KEY = 'cloudbase:sso-exchange-miss';
const EXCHANGE_MISS_MAX = 2;
const EXCHANGE_MISS_WINDOW = 120000;

function bumpExchangeMiss() {
  try {
    const raw = String(sessionStorage.getItem(EXCHANGE_MISS_KEY) || '');
    const parts = raw.split(':');
    const n = Number(parts[0]) || 0;
    const t = Number(parts[1]) || 0;
    const count = t && Date.now() - t < EXCHANGE_MISS_WINDOW ? n + 1 : 1;
    sessionStorage.setItem(EXCHANGE_MISS_KEY, count + ':' + Date.now());
    return count;
  } catch (e) {
    return EXCHANGE_MISS_MAX;   // sessionStorage 不可用时不重试，避免死循环
  }
}

function clearExchangeMiss() {
  try {
    sessionStorage.removeItem(EXCHANGE_MISS_KEY);
  } catch (e) {
    /* ignore */
  }
}

/**
 * 剥掉 Keycloak 回跳后残留在页面 URL 上的 `code` / `state` / `session_state`。
 *
 * 必须从 `state=` 起整体截断而不是逐个 delete：Keycloak 每次回跳都会往 redirect_uri
 * 上追加新参数，逐个删会留下 `?&` 之类的残渣，下一次再拼 redirect_uri 就继续叠加。
 */
function cleanPageUrl(href) {
  return href.replace(/([&?])(state|session_state|code)=.*$/, '');
}

/** 当前 URL 上是否带着 Keycloak 回跳的 `code`。 */
function hasSsoCode() {
  try {
    return new URLSearchParams(window.location.search).getAll('code').length > 0;
  } catch (e) {
    return false;
  }
}

/**
 * Keycloak 回跳后，用 URL 上的 `code` 换平台 token 并落到 sessionStorage。
 *
 * 新窗口打开微应用时 sessionStorage 是空的（storage 不跨窗口共享），但 Keycloak 侧的
 * SSO 会话还在——于是网关 401 → 跳 Keycloak → Keycloak 认为已登录、立刻带 code 回跳。
 * 这一轮如果不换票，下一次请求仍然 401，就形成无限循环。所以取 open-id 之前必须先换票。
 *
 * `code` 可能不止一个：每轮循环都会把上轮的完整 URL 塞进 redirect_uri，参数逐轮累积。
 * 取最后一个（最新的），与数桥/海星前端的 `codes[codes.length - 1]` 一致。
 *
 * 换票接口 `GET <平台前缀>/auth/getToken` 把 token 放在**响应头** `access_token` /
 * `id_token` 里（body 为空），`redirect_uri` 由请求头 `indexUrl` 提供，且必须是去掉
 * `state` 之后的干净页面地址，否则 Keycloak 侧校验不通过。
 */
async function completeSsoCallback(baseHeaders) {
  const params = new URLSearchParams(window.location.search);
  const codes = params.getAll('code');
  if (codes.length === 0) return SSO_NO_CODE;
  const code = codes[codes.length - 1];
  const cleanUrl = cleanPageUrl(window.location.href);
  let token = '';
  let idToken = '';
  // 换票走网关的 getToken 特判分支，该分支在 token 校验之前，但**仍然要求
  // client_id 与 realm 头**（缺失会直接 401「客户端不能为空」）。这里复用
  // auth-info 拿到的认证基础头，剥掉 Authorization 与 indexUrl —— 后者由本函数
  // 按 cleanUrl 重新给（必须与本次换票的 redirect_uri 严格一致）。
  const headers = { ...baseHeaders };
  delete headers.Authorization;
  delete headers.indexUrl;
  headers.indexUrl = cleanUrl;
  // 前缀已在 auth-info 阶段确定，只打这一个；再逐个试探只会多出无意义的 404。
  const prefixes = resolvedApiPrefix ? [resolvedApiPrefix] : platformApiPrefixes(platformApiPrefix);
  for (const prefix of prefixes) {
    try {
      const resp = await fetch(`${prefix}/auth/getToken?code=${encodeURIComponent(code)}`, {
        credentials: 'include',
        headers
      });
      if (!resp.ok) continue;
      token = resp.headers.get('access_token') || '';
      idToken = resp.headers.get('id_token') || '';
      if (token) break;
    } catch (e) {
      // 该前缀不可用，试下一个
    }
  }
  if (!token) {
    // 换票失败 ≠ 单点登录配置错误：网关的 getToken 在 Keycloak 拒绝时是「200 + 空
    // token」（异常被吞掉，body 也空），最常见的成因是地址栏里的 code 已被用过或
    // 已过期——多标签同时回跳、刷新页面、把带 code 的地址再打开一次都会这样。这类
    // code 重放多少次都换不出 token，但**换一枚新 code 就能过**：先摘掉地址栏里的
    // SSO 参数，退回「没带 code」的分支，让下面的 /open-id 401 重新跳一次 SSO。
    // 只有连续两轮都换不出来（两分钟窗口）才判成配置问题，交上层报错。
    if (window.history && typeof window.history.replaceState === 'function') {
      window.history.replaceState(null, '', cleanUrl);
    }
    if (bumpExchangeMiss() < EXCHANGE_MISS_MAX) return SSO_NO_CODE;
    return SSO_EXCHANGE_FAILED;
  }
  clearExchangeMiss();
  sessionStorage.setItem(TOKEN_KEY, token);
  if (idToken) sessionStorage.setItem(ID_TOKEN_KEY, idToken);
  // 换完票立刻把 code/state 从地址栏摘掉：不清的话下次读到的还是这批旧 code，
  // 而 code 是一次性的（Keycloak 换过就失效），重放必然失败。
  if (window.history && typeof window.history.replaceState === 'function') {
    window.history.replaceState(null, '', cleanUrl);
  }
  return SSO_EXCHANGED;
}

/**
 * 取当前微应用 OpenID，命中 sessionStorage 缓存就不再请求。
 *
 * OpenID 由 `appId + 平台用户 ID + salt` 派生，同一用户在同一微应用内恒定
 * （切换微应用才变）。因此它天然可以缓存：只要平台登录用户没变，重复请求
 * `/open-id` 拿到的必然是同一个值。缓存放 sessionStorage，与 `IDATA-*` 系列
 * 同口径——按 tab 隔离，不会把微应用 A 的身份带给微应用 B。
 *
 * 缓存键带上 appId：同一 tab 内切换到别的微应用（预览、跳转）时不会张冠李戴。
 */
async function resolveOpenId(headers, sso) {
  const knownAppId = resolveKnownAppId();
  if (knownAppId) {
    try {
      const cached = sessionStorage.getItem(`${OPEN_ID_KEY}:${knownAppId}`);
      if (cached) return { openId: cached, appId: knownAppId };
    } catch (e) {
      // sessionStorage 不可用时退化为每次都请求
    }
  }

  const resp = await fetch(`${Parse.serverURL}/open-id`, {
    headers,
    credentials: 'include'
  });
  if (!resp.ok) {
    const loginUrl = resp.headers.get('location') || resp.headers.get('Location');
    if (resp.status === 401 && loginUrl) {
      // 刚用这一轮的 code 换过票仍然 401：再跳一次必然是"Keycloak 认为已登录 →
      // 立刻带新 code 回跳"的无限循环，这里直接失败退出，交给上层报错。
      if (sso === SSO_EXCHANGED) throw new Error('获取微应用 OpenID 失败（换票后仍无权限）');
      // redirect_uri 用**去掉 code/state 之后**的页面地址：直接拼 window.location.href
      // 会把上一轮的 code/state 一并塞进去，Keycloak 每轮再追加一组，URL 几何级膨胀。
      window.location.href = loginUrl + encodeURIComponent(cleanPageUrl(window.location.href));
      throw new Error('NEED_LOGIN');
    }
    // 401 但网关没回 location（如租户头缺失的 401「客户端不能为空」）：语义上仍是
    // 「未登录」而不是「登录失败」——按 NEED_LOGIN 抛出，让页面渲染「去登录」闸门；
    // 真失败（500 / 换票后仍 401 等）才走下面的通用错误。
    if (resp.status === 401 && sso !== SSO_EXCHANGED) throw new Error('NEED_LOGIN');
    throw new Error('获取微应用 OpenID 失败');
  }
  const body = await resp.json();
  const openId = body && body.openId;
  // appId 由服务端按 Referer/回执解析后回传：预览态页面自己拿不到 appId，
  // 靠它给本地会话分命名空间；发布态回传值与 URL 一致，可直接采用。
  const appId = (body && body.appId) || knownAppId;
  try {
    if (openId && appId) sessionStorage.setItem(`${OPEN_ID_KEY}:${appId}`, openId);
    rememberPreviewAppId(appId);
  } catch (e) {
    // 缓存失败不影响本次会话
  }
  return { openId, appId };
}

/**
 * 自托管分支：数据面是本项目的 server/cloudserver.py，不接平台网关。
 * 没有 auth-info / open-id / SSO，也不再需要 client_id、realm、Authorization 这类
 * 网关头——直接起一个匿名的 Parse 会话即可（登录态由业务层 ri_app_users 判）。
 */
function isSelfHosted() {
  var u = String((initOptions && initOptions.serverURL) || '');
  return !!(initOptions && initOptions.selfHosted)
    || /^\/cloudbase\//.test(u)
    || /^https?:\/\/[^/]+:\d+\/cloudbase\//.test(u);
}

async function loginCloud() {
  if (sessionPromise) return sessionPromise;
  if (!isSelfHosted()) {
    /* 平台网关分支（原实现）：不在自托管部署里使用，保留以兼容旧引用 */
    sessionPromise = (async () => {
      const headers = await cloudGatewayHeaders();
      const { openId } = await resolveOpenId(headers, 'no-code');
      useNamespacedSessionStorage();
      installParseGatewayHeaders();
      await Parse.User.logInWith('anonymous', { authData: { id: openId } });
      return Parse.User.current();
    })();
  } else {
    sessionPromise = (async () => {
      useNamespacedSessionStorage();
      try { installParseGatewayHeaders(); } catch (e) { /* 数据面不要网关鉴权头 */ }
      /* 自托管数据面不做用户/会话：不建 Parse 用户，直接算已登录。
         Parse SDK 5.3 的 User.logInWith() 走 linkWith() 时，会把一个空的 `new User()`
         交给 setCurrentUser() -> updateUserOnDisk() -> toJSON()，而没注册匿名 provider 时
         那个 User 的 _obj 是 null -> 直接炸。业务层本来就不用 Parse.User，
         这里把 setCurrentUser 换成空操作，data 面照常。 */
      try {
        const P = (Parse && Parse.CoreManager) ? Parse.CoreManager : null;
        const uc = P && P.getUserController ? P.getUserController() : null;
        if (uc && typeof uc.setCurrentUser === 'function' && !uc.__selfHostPatched) {
          uc.setCurrentUser = function () { return Promise.resolve(); };
          uc.__selfHostPatched = true;
        }
      } catch (e) { /* 4.x 没有 CoreManager：忽略，不影响数据面 */ }
      return null;
    })();
  }
  try {
    return await sessionPromise;
  } catch (error) {
    sessionPromise = null;
    gatewayHeadersPromise = null;
    gatewayHeaders = {};
    resolvedApiPrefix = '';
    throw error;
  }
}

/** 209（会话失效）兜底：注销本地会话 → 重新登录 → 重放一次。 */
async function withSession(work) {
  try {
    return await work();
  } catch (error) {
    if (error instanceof Parse.Error && error.code === Parse.Error.INVALID_SESSION_TOKEN) {
      await Parse.User.logOut().catch(() => undefined);
      // 平台可能已刷新 token：丢弃会话与网关头缓存，重新组装后重登
      sessionPromise = null;
      gatewayHeadersPromise = null;
      gatewayHeaders = {};
      // openId 缓存一并丢弃：209 也可能是身份侧失效，留着旧值会反复用同一个坏身份
      clearOpenIdCache();
      await loginCloud();
      return work();
    }
    throw error;
  }
}

/** 清掉当前微应用的 openId 缓存（其它微应用的不动）。 */
function clearOpenIdCache() {
  try {
    sessionStorage.removeItem(openIdCacheKey(resolveKnownAppId()));
  } catch (e) {
    // 忽略：清不掉只会让下次多打一次 open-id
  }
}

/**
 * 退出当前微应用的会话。
 *
 * **退出是按微应用隔离的**：同一 tab 里 A 退出不影响 B。这由两处保证——
 * `Parse.User.logOut()` 走的是上面那个按 appId 分键的存储后端，只会删掉本应用的
 * `currentUser`；openId 缓存键同样带 appId 后缀，也只清本应用那一份。
 *
 * 平台 token（`IDATA-token` / `IDATA-ID-token`）**不在这里清**：它属于平台登录态，
 * 由平台侧退出流程管理，微应用擅自清掉会让同 tab 的其它微应用一起掉线。
 */
async function logoutCloud() {
  await Parse.User.logOut().catch(() => undefined);
  clearOpenIdCache();
  sessionPromise = null;
  gatewayHeadersPromise = null;
  gatewayHeaders = {};
  resolvedApiPrefix = '';
  // 预览回执 → appId 的映射也一并丢掉：退出后重新登录会重新走 open-id 取回，
  // 留着只会让"退出后再进"复用上一个 appId 的会话槽位。
  const receipt = previewReceiptId();
  if (receipt) {
    try {
      sessionStorage.removeItem(`${PREVIEW_APP_ID_KEY}:${receipt}`);
    } catch (e) {
      // 忽略
    }
  }
}

/**
 * 当前会话的微应用 OpenID（`mo_` 前缀）。
 *
 * 业务字段要记录"这是谁的操作"时用它：同一用户在同一微应用内恒定，跨微应用不可关联。
 * **不要**用 `Parse.User.current().id`——那是 Parse 底层用户 id，只服务于 owner 与 ACL，
 * 不参与业务标识，也不随数据返回给前端。
 *
 * @returns {string|null} 未登录/无会话缓存时返回 null
 */
function currentOpenId() {
  const user = Parse.User.current();
  if (!user) return null;
  const authData = user.get('authData') || {};
  return (authData.anonymous && authData.anonymous.id) || null;
}

/**
 * 显式写 owner。
 *
 * **通常不需要调用**：创建对象时后端会把 owner 强制设为本次会话用户，自创建后不可改。
 * 保留此导出只为兼容既有代码；`obj.save()` 前调不调都一样。
 *
 * @deprecated 用后端自动写入，不要依赖此函数
 */
function setOwner(object) {
  object.set('owner', Parse.User.current());
  return object;
}

/**
 * 按档位显式设置 ACL。**只在故意收窄时使用**。
 *
 * 默认不调用：后端每次写入都会按表绑定档位自动设置 ACL，放宽无效。仅当这一条记录
 * 要比表档位更私密时（如表是"应用内可读"、这条只给自己看）才需要显式收窄。
 *
 * @param {Parse.Object} object
 * @param {'CREATOR_READ_WRITE'|'APP_READ_CREATOR_WRITE'|'PUBLIC_READ_WRITE'} tier
 */
function applyACL(object, tier) {
  const user = Parse.User.current();
  if (tier === 'CREATOR_READ_WRITE') {
    object.setACL(new Parse.ACL(user));
  } else if (tier === 'APP_READ_CREATOR_WRITE') {
    const acl = new Parse.ACL(user);
    acl.setPublicReadAccess(true);
    object.setACL(acl);
  } else if (tier !== 'PUBLIC_READ_WRITE') {
    throw new Error(`未知权限档: ${tier}`);
  }
  // PUBLIC_READ_WRITE 传不传都一样：后端的上限就是完整开放，设了也不会放宽；
  // 若要在这个兜底档里收窄，传更窄的档位而不是这个。
  return object;
}




/* 自托管版：没有打包器、没有 ESM。parse-sdk.js 作为普通脚本加载，
   把接口挂到 window.ParseSdk，cloud.js 从那儿取（不再 import）。 */
window.ParseSdk = {
  initCloud, isInitialized, cloudGatewayHeaders, loginCloud, withSession, logoutCloud,
  currentOpenId, setOwner, applyACL, Parse
};
