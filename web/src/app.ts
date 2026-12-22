import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js";

type Account = { id: number; token: string };
type Me = { id: number; following: number[] };
type Post = { id: number; author: number; body: string; privatePost: boolean; likes: number[] };
type Filter = "all" | "mine" | "private";
type CryptoInfo = { algorithm: string; keyId: string; publicKey: string; httpsUrl: string; tls: boolean; hybrid: boolean; keyExchange: string };
type SignatureReceipt = { algorithm: string; keyId: string; signature: string };

const $ = <T extends HTMLElement>(id: string): T => {
  const node = document.getElementById(id);
  if (!node) throw new Error("Missing interface element: " + id);
  return node as T;
};

const storageKey = "gyeol.accounts.v1";
const activeKey = "gyeol.active.v1";
const encoder = new TextEncoder();
let saved: Account[] = [];
let active: Account | null = null;
let following: number[] = [];
let posts: Post[] = [];
let filter: Filter = "all";
let generation = 0;
let loadVersion = 0;
let accountBusy = false;
let mutationBusy = false;
let feedLoading = false;
let toastTimer = 0;
let feedError = "";
let cryptoInfo: CryptoInfo | null = null;
const searchInput = $<HTMLInputElement>("search-input");

function decodeBase64(value: string): Uint8Array {
  return Uint8Array.from(atob(value), ch => ch.charCodeAt(0));
}

function postSigningBytes(post: Post): Uint8Array {
  const body = btoa(String.fromCharCode(...encoder.encode(post.body)));
  return encoder.encode(["gyeol-post-v1", String(post.id), String(post.author), String(post.privatePost), body].join("\n"));
}

async function loadCryptoInfo(): Promise<void> {
  try {
    const info = await api<CryptoInfo>("/crypto");
    const publicKey = decodeBase64(info.publicKey);
    const fingerprint = new Uint8Array(await crypto.subtle.digest("SHA-256", publicKey));
    const keyId = Array.from(fingerprint, byte => byte.toString(16).padStart(2, "0")).join("");
    if (keyId !== info.keyId || info.algorithm !== "ML-DSA-65") throw new Error("서명 키 응답이 유효하지 않아요.");
    const pinned = localStorage.getItem("gyeol.signing-key.v1");
    if (pinned && pinned !== info.keyId) throw new Error("기존에 기록된 서버 서명 키와 달라요.");
    if (!pinned) localStorage.setItem("gyeol.signing-key.v1", info.keyId);
    cryptoInfo = info;
    $("crypto-status").textContent = info.hybrid ? "PQ TLS" : info.tls ? "HTTPS" : "HTTP";
    $("crypto-transport").textContent = info.hybrid ? "TLS 1.3 · X25519 + ML-KEM-768" : "현재 연결은 양자내성 TLS가 아니에요.";
    const link = $<HTMLAnchorElement>("crypto-https");
    if (!info.hybrid && /^https:\/\/127\.0\.0\.1:\d+$/.test(info.httpsUrl)) {
      link.href = info.httpsUrl;
      link.hidden = false;
    }
    const key = $<HTMLButtonElement>("crypto-key-id");
    key.textContent = info.keyId.slice(0, 18) + "… ↗";
    key.disabled = false;
  } catch (error) {
    cryptoInfo = null;
    $("crypto-status").textContent = "확인 필요";
    $("crypto-transport").textContent = messageOf(error);
  }
}

async function verifyPost(post: Post, control: HTMLButtonElement): Promise<void> {
  if (!active) return;
  const token = active.token;
  const epoch = generation;
  control.disabled = true;
  control.textContent = "검증 중…";
  try {
    if (!cryptoInfo) await loadCryptoInfo();
    const info = cryptoInfo;
    if (!info) throw new Error("서명 키를 확인할 수 없어요.");
    const receipt = await api<SignatureReceipt>("/posts/" + post.id + "/signature", "GET", token);
    const valid = receipt.algorithm === info.algorithm && receipt.keyId === info.keyId &&
      ml_dsa65.verify(decodeBase64(receipt.signature), postSigningBytes(post), decodeBase64(info.publicKey), {context: encoder.encode("gyeol-post-v1")});
    if (epoch !== generation) return;
    if (!valid) throw new Error("서명이 게시물 내용과 일치하지 않아요.");
    control.classList.add("verified");
    control.textContent = "서명 확인 ✓";
    notify("ML-DSA-65 서명을 브라우저에서 확인했어요.");
  } catch (error) {
    if (epoch === generation) { control.classList.add("invalid"); control.textContent = "서명 확인 실패"; notify(messageOf(error), true); }
  } finally { control.disabled = false; }
}

function readStorage(): void {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(storageKey) || "[]");
    if (Array.isArray(value)) {
      saved = value.filter((item): item is Account =>
        !!item && typeof item === "object" && Number.isSafeInteger(item.id) &&
        item.id > 0 && typeof item.token === "string" && /^[a-f0-9]{64}$/i.test(item.token));
    }
  } catch {
    saved = [];
  }
}

function saveStorage(): void {
  try {
    localStorage.setItem(storageKey, JSON.stringify(saved));
    if (active) localStorage.setItem(activeKey, String(active.id));
    else localStorage.removeItem(activeKey);
  } catch {
    // Browser storage may be unavailable; the current session still works.
  }
}

class APIError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

async function api<T>(path: string, method = "GET", token?: string, body?: unknown): Promise<T> {
  const headers = new Headers({ Accept: "application/json" });
  if (token) headers.set("Authorization", "Bearer " + token);
  if (body !== undefined) headers.set("Content-Type", "application/json");
  let response: Response;
  try {
    response = await fetch(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), cache: "no-store" });
  } catch {
    setStatus(false);
    throw new Error("서버에 연결할 수 없어요. SNS 서버를 실행한 뒤 다시 시도해 주세요.");
  }
  if (!response.ok) {
    if (response.status >= 500) setStatus(false);
    if (response.status === 401) throw new APIError(401, "유효하지 않은 인증 토큰이에요.");
    if (response.status === 409) throw new APIError(409, "요청을 승인할 수 없어요. 사용자 ID 또는 접근 권한을 확인해 주세요.");
    if (response.status === 429) {
      const retry = Number(response.headers.get("Retry-After"));
      throw new APIError(429, Number.isFinite(retry) && retry > 0 ? retry + "초 후 다시 시도해 주세요." : "요청이 너무 많아요. 잠시 뒤 다시 시도해 주세요.");
    }
    throw new APIError(response.status, response.status >= 500 ? "서버 오류가 발생했어요. 잠시 뒤 다시 시도해 주세요." : "입력 내용을 확인해 주세요.");
  }
  setStatus(true);
  return await response.json() as T;
}

function setStatus(ready: boolean): void {
  const node = $("server-status");
  node.classList.toggle("is-online", ready);
  node.classList.toggle("is-offline", !ready);
  $("status-label").textContent = ready ? "서버 연결됨" : "서버 연결 끊김";
}

function notify(message: string, error = false): void {
  window.clearTimeout(toastTimer);
  const toast = $("toast");
  toast.hidden = false;
  toast.classList.toggle("is-error", error);
  $("toast-message").textContent = message;
  toastTimer = window.setTimeout(() => { toast.hidden = true; }, 4000);
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : "요청 중 오류가 발생했어요.";
}

function node<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function button(text: string, className: string, handler: () => void): HTMLButtonElement {
  const element = node("button", className, text);
  element.type = "button";
  element.addEventListener("click", handler);
  return element;
}

function shortID(id: number): string { return String(id).slice(-5); }

function avatar(id: number, small = false): HTMLSpanElement {
  const element = node("span", "avatar" + (small ? " avatar-small" : ""), shortID(id).slice(-2));
  element.dataset.color = String(id % 5);
  element.setAttribute("aria-hidden", "true");
  return element;
}

function setAvatar(element: HTMLElement, id: number): void {
  element.textContent = shortID(id).slice(-2);
  element.dataset.color = String(id % 5);
}

async function copyText(text: string, label: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    notify(label + " 복사 완료");
  } catch {
    const input = node("textarea");
    input.value = text;
    input.className = "copy-helper";
    document.body.append(input);
    input.select();
    const copied = document.execCommand("copy");
    input.remove();
    notify(copied ? label + " 복사 완료" : "클립보드 복사에 실패했어요.", !copied);
  }
}

const dialog = $<HTMLDialogElement>("account-dialog");
function openAccounts(): void {
  renderSaved();
  if (!dialog.open) dialog.showModal();
}

function renderSaved(): void {
  const sidebar = $("saved-accounts");
  const list = $("dialog-saved");
  sidebar.replaceChildren();
  list.replaceChildren();
  $("saved-section").hidden = saved.length === 0;
  $("dialog-saved-section").hidden = saved.length === 0;
  for (const account of saved) {
    const makeSwitch = (): HTMLButtonElement => {
      const item = node("button", "saved-account");
      item.type = "button";
      item.classList.toggle("selected", active?.id === account.id);
      item.append(avatar(account.id, true), node("span", "", "계정 · " + shortID(account.id)));
      item.append(node("span", "saved-current", active?.id === account.id ? "사용 중" : "↗"));
      item.addEventListener("click", () => void activate(account.token));
      item.disabled = accountBusy;
      return item;
    };
    sidebar.append(makeSwitch());
    const row = node("div", "dialog-account-row");
    row.append(makeSwitch());
    const forget = button("제거", "text-button danger", () => {
      if (active?.id === account.id) signOut();
      saved = saved.filter(item => item.id !== account.id);
      saveStorage();
      renderSaved();
      notify("이 브라우저에서 계정을 제거했어요.");
    });
    forget.disabled = accountBusy || mutationBusy;
    row.append(forget);
    list.append(row);
  }
}

function renderAccount(): void {
  $("empty-account").hidden = active !== null;
  $("active-account").hidden = active === null;
  $("welcome").hidden = active !== null;
  $("composer").hidden = active === null;
  $("feed-search").hidden = active === null;
  $("token-security").hidden = active === null;
  for (const id of ["sign-out", "copy-token", "security-open", "rotate-token", "revoke-tokens"]) {
    $<HTMLButtonElement>(id).disabled = !active || accountBusy || mutationBusy;
  }
  $<HTMLInputElement>("follow-id").disabled = !active || mutationBusy;
  $<HTMLButtonElement>("follow-submit").disabled = !active || mutationBusy;
  $<HTMLButtonElement>("refresh").disabled = feedLoading || !active;
  if (active) {
    setAvatar($("account-avatar"), active.id);
    setAvatar($("composer-avatar"), active.id);
    $("account-name").textContent = "계정 · " + shortID(active.id);
    $("copy-id").textContent = String(active.id) + " ↗";
  }
  renderSaved();
  renderFollowing();
  updateComposer();
}

function renderFollowing(): void {
  $("following-count").textContent = String(following.length);
  const list = $("following-list");
  list.replaceChildren();
  if (!following.length) {
    list.append(node("p", "small-empty", active ? "아직 팔로우한 계정이 없어요." : "팔로우 중인 계정이 여기에 표시돼요."));
    return;
  }
  for (const id of following) {
    const row = node("div", "following-row");
    const info = node("div", "following-info");
    info.append(avatar(id, true));
    const details = node("div", "following-details");
    details.append(node("strong", "", "사용자 " + shortID(id)), button(String(id), "text-button id-text", () => void copyText(String(id), "사용자 ID")));
    info.append(details);
    const remove = button("해제", "button button-small button-outline", () => void changeFollow(id, false));
    remove.disabled = mutationBusy;
    row.append(info, remove);
    list.append(row);
  }
}

function renderFeed(): void {
  const list = $("feed-list");
  list.setAttribute("aria-busy", String(feedLoading));
  const query = searchInput.value.trim().toLocaleLowerCase("ko");
  $("search-clear").hidden = !searchInput.value;
  const filtered = posts.filter(post =>
    (filter === "all" || (post.author === active?.id && (filter === "mine" || post.privatePost))) &&
    (!query || post.body.toLocaleLowerCase("ko").includes(query) || String(post.author).includes(query)));
  $("feed-count").textContent = filtered.length + "개";
  list.replaceChildren();
  if (feedError) {
    const empty = node("div", "empty-state");
    empty.append(node("span", "empty-symbol", "!"), node("h3", "", "피드를 불러오지 못했어요"), node("p", "", feedError));
    empty.append(button("다시 시도", "button button-outline", () => void refresh()));
    list.append(empty);
    return;
  }
  if (feedLoading && !filtered.length) {
    const loading = node("div", "loading-card card");
    loading.setAttribute("role", "status");
    loading.append(node("span", "spinner"), node("p", "", "피드를 불러오고 있어요…"));
    list.append(loading);
    return;
  }
  if (!filtered.length) {
    const empty = node("div", "empty-state");
    const title = query ? "검색 결과가 없어요" : !active ? "아직 피드가 비어 있어요" : filter === "private" ? "비공개 게시물이 없어요" : filter === "mine" ? "아직 작성한 게시물이 없어요" : "첫 이야기를 기다리고 있어요";
    const description = query ? "다른 검색어를 입력해 보세요." : !active ? "계정을 만들면 게시물을 작성하고 사람들을 팔로우할 수 있어요." : filter === "private" ? "새 게시물에서 나만 보기를 선택해 보세요." : "게시물을 작성하거나 새로운 사람을 팔로우해 보세요.";
    empty.append(node("span", "empty-symbol", filter === "private" ? "◈" : "≋"), node("h3", "", title), node("p", "", description));
    list.append(empty);
    return;
  }
  for (const post of filtered) {
    const own = post.author === active?.id;
    const liked = post.likes.includes(active?.id ?? -1);
    const card = node("article", "post-card card");
    const head = node("div", "post-head");
    const profile = node("div", "post-profile");
    profile.append(avatar(post.author));
    const detail = node("div", "post-author");
    detail.append(node("strong", "", own ? "나 · " + shortID(post.author) : "사용자 " + shortID(post.author)));
    detail.append(button(String(post.author), "text-button id-text", () => void copyText(String(post.author), "사용자 ID")));
    profile.append(detail);
    const visibility = node("span", "visibility-tag" + (post.privatePost ? " is-private" : ""), post.privatePost ? "◈ 나만 보기" : "◉ 공개");
    head.append(profile, visibility);
    const body = node("p", "post-content", post.body);
    const actions = node("div", "post-actions");
    const like = button((liked ? "♥" : "♡") + "  " + post.likes.length, "action-button like-action" + (liked ? " liked" : ""), () => void mutate("/posts/" + post.id + "/likes", liked ? "DELETE" : "PUT", liked ? "좋아요를 취소했어요." : "좋아요를 눌렀어요."));
    like.setAttribute("aria-pressed", String(liked));
    like.setAttribute("aria-label", (liked ? "좋아요 취소" : "좋아요") + ", " + post.likes.length + "개");
    like.disabled = mutationBusy;
    actions.append(like);
    const verify = button("서명 확인", "action-button verify-action", () => void verifyPost(post, verify));
    verify.disabled = mutationBusy;
    actions.append(verify);
    if (own) {
      const remove = button("삭제", "action-button delete-action", () => {
        if (window.confirm("이 게시물을 삭제할까요?")) void mutate("/posts/" + post.id, "DELETE", "게시물을 삭제했어요.");
      });
      remove.disabled = mutationBusy;
      actions.append(remove);
    } else {
      const isFollowing = following.includes(post.author);
      const followButton = button(isFollowing ? "팔로잉 ✓" : "＋ 팔로우", "action-button follow-action", () => void changeFollow(post.author, !isFollowing));
      followButton.disabled = mutationBusy;
      actions.append(followButton);
    }
    card.append(head, body, actions);
    list.append(card);
  }
}

function switchFilter(value: Filter): void {
  filter = value;
  document.querySelectorAll<HTMLButtonElement>("[data-filter]").forEach(item => {
    const selected = item.dataset.filter === value;
    item.classList.toggle("is-active", selected);
    item.setAttribute("aria-pressed", String(selected));
  });
  const labels = {
    all: ["홈 피드", "팔로우한 사람들과 나의 게시물을 만나보세요."],
    mine: ["내 게시물", "지금까지 작성한 나의 이야기입니다."],
    private: ["비공개 게시물", "나만 볼 수 있는 소중한 이야기입니다."]
  };
  $("page-title").replaceChildren(document.createTextNode(labels[value][0]), node("span", "", "."));
  $("page-description").textContent = labels[value][1];
  renderFeed();
}

const bodyInput = $<HTMLTextAreaElement>("post-body");
function updateComposer(): void {
  const bytes = encoder.encode(bodyInput.value).length;
  $("byte-count").textContent = bytes + " / 4096 B";
  $("byte-count").classList.toggle("is-over", bytes > 4096);
  $<HTMLButtonElement>("publish").disabled = !active || mutationBusy || !bodyInput.value.trim() || bytes > 4096;
  bodyInput.disabled = !active || mutationBusy;
  $<HTMLSelectElement>("post-visibility").disabled = !active || mutationBusy;
}

async function refresh(): Promise<void> {
  if (!active) return;
  const current = active;
  const epoch = generation;
  const version = ++loadVersion;
  feedLoading = true;
  feedError = "";
  renderFeed();
  renderAccount();
  try {
    const [me, result] = await Promise.all([
      api<Me>("/me", "GET", current.token),
      api<Post[]>("/feed", "GET", current.token)
    ]);
    if (epoch !== generation || version !== loadVersion) return;
    following = me.following;
    posts = result;
  } catch (error) {
    if (epoch !== generation || version !== loadVersion) return;
    feedError = messageOf(error);
    if (error instanceof APIError && error.status === 401) {
      signOut();
      notify("인증 토큰이 유효하지 않아요. 다시 로그인해 주세요.", true);
      return;
    }
  } finally {
    if (epoch === generation && version === loadVersion) {
      feedLoading = false;
      renderAccount();
      renderFeed();
    }
  }
}

function remember(account: Account): void {
  saved = [account, ...saved.filter(item => item.id !== account.id)].slice(0, 16);
  active = account;
  generation++;
  posts = [];
  following = [];
  feedError = "";
  bodyInput.value = "";
  searchInput.value = "";
  saveStorage();
  renderAccount();
  renderFeed();
  if (dialog.open) dialog.close();
  void refresh();
}

function setAccountBusy(busy: boolean): void {
  accountBusy = busy;
  for (const id of ["create-account", "create-first", "login-submit", "login-first"]) $<HTMLButtonElement>(id).disabled = busy;
  renderAccount();
}

async function rotateCredential(): Promise<void> {
  if (!active || accountBusy || mutationBusy) return;
  if (!window.confirm("새 토큰을 저장하고 기존 토큰을 폐기할까요? 다른 기기에서는 새 토큰으로 로그인해야 합니다.")) return;
  const previous = active;
  mutationBusy = true;
  setAccountBusy(true);
  renderFeed();
  try {
    const issued = await api<Account>("/me/token", "POST", previous.token);
    if (issued.id !== previous.id || !/^[a-f0-9]{64}$/.test(issued.token)) throw new Error("새 토큰 응답을 확인할 수 없어요.");
    const updated = [issued, ...saved.filter(account => account.id !== issued.id)].slice(0, 16);
    try {
      // Save the replacement before revoking the existing credential. If storage
      // is unavailable, the original credential remains usable.
      localStorage.setItem(storageKey, JSON.stringify(updated));
    } catch {
      throw new Error("새 토큰을 저장하지 못했어요. 이전 토큰은 계속 사용할 수 있어요.");
    }
    active = issued;
    saved = updated;
    generation++;
    saveStorage();
    try {
      await api("/me/tokens/others", "DELETE", issued.token);
      notify("새 토큰을 저장하고 이전 토큰을 폐기했어요.");
    } catch {
      notify("새 토큰은 저장했어요. 토큰 폐기 버튼으로 이전 토큰을 다시 정리해 주세요.", true);
    }
    void refresh();
  } catch (error) {
    notify(messageOf(error), true);
  } finally {
    mutationBusy = false;
    setAccountBusy(false);
    renderFeed();
  }
}

async function revokeCredentials(): Promise<void> {
  if (!active || accountBusy || mutationBusy) return;
  if (!window.confirm("현재 인증 토큰을 제외한 모든 이전 토큰을 폐기할까요?")) return;
  const token = active.token;
  setAccountBusy(true);
  try {
    await api("/me/tokens/others", "DELETE", token);
    notify("다른 인증 토큰을 모두 폐기했어요.");
  } catch (error) { notify(messageOf(error), true); }
  finally { setAccountBusy(false); }
}

async function activate(token: string): Promise<void> {
  if (accountBusy) return;
  setAccountBusy(true);
  try {
    const clean = token.trim();
    const me = await api<Me>("/me", "GET", clean);
    remember({ id: me.id, token: clean });
    notify("계정에 연결했어요.");
    $<HTMLInputElement>("login-token").value = "";
  } catch (error) { notify(messageOf(error), true); }
  finally { setAccountBusy(false); }
}

async function createAccount(): Promise<void> {
  if (accountBusy) return;
  setAccountBusy(true);
  try {
    const account = await api<Account>("/users", "POST");
    remember(account);
    notify("새 계정이 생성됐어요. 내 ID를 공유할 수 있어요.");
  } catch (error) { notify(messageOf(error), true); }
  finally { setAccountBusy(false); }
}

function signOut(): void {
  active = null;
  generation++;
  posts = [];
  following = [];
  feedLoading = false;
  feedError = "";
  bodyInput.value = "";
  searchInput.value = "";
  saveStorage();
  renderAccount();
  renderFeed();
}

async function mutate(path: string, method: string, success: string, data?: unknown): Promise<boolean> {
  if (!active || mutationBusy) return false;
  const epoch = generation;
  const token = active.token;
  mutationBusy = true;
  renderAccount();
  renderFeed();
  try {
    await api(path, method, token, data);
    if (epoch === generation) {
      notify(success);
      await refresh();
      return true;
    }
    return false;
  } catch (error) {
    if (epoch === generation) notify(messageOf(error), true);
    return false;
  } finally {
    mutationBusy = false;
    renderAccount();
    renderFeed();
  }
}

async function changeFollow(id: number, add: boolean): Promise<boolean> {
  if (id === active?.id) { notify("나 자신을 팔로우할 수 없어요.", true); return false; }
  return await mutate("/follows/" + id, add ? "PUT" : "DELETE", add ? "팔로우했어요." : "팔로우를 해제했어요.");
}

$("create-first").addEventListener("click", () => void createAccount());
$("create-account").addEventListener("click", () => void createAccount());
$("account-open").addEventListener("click", openAccounts);
$("security-open").addEventListener("click", () => { openAccounts(); $<HTMLButtonElement>("rotate-token").focus(); });
$("rotate-token").addEventListener("click", () => void rotateCredential());
$("revoke-tokens").addEventListener("click", () => void revokeCredentials());
$("login-first").addEventListener("click", () => { openAccounts(); $<HTMLInputElement>("login-token").focus(); });
$("close-dialog").addEventListener("click", () => dialog.close());
$("login-form").addEventListener("submit", event => {
  event.preventDefault();
  const token = $<HTMLInputElement>("login-token").value.trim();
  if (!/^[a-f0-9]{64}$/i.test(token)) { notify("64자리 인증 토큰을 입력해 주세요.", true); return; }
  void activate(token);
});
$("copy-id").addEventListener("click", () => { if (active) void copyText(String(active.id), "사용자 ID"); });
$("crypto-key-id").addEventListener("click", () => { if (cryptoInfo) void copyText(cryptoInfo.keyId, "서명 공개키 지문"); });
$("copy-token").addEventListener("click", () => { if (active) void copyText(active.token, "인증 토큰"); });
$("sign-out").addEventListener("click", () => { signOut(); notify("로그아웃했어요."); });
$("refresh").addEventListener("click", () => void refresh());
$("close-toast").addEventListener("click", () => { $("toast").hidden = true; });
bodyInput.addEventListener("input", updateComposer);
searchInput.addEventListener("input", renderFeed);
$("search-clear").addEventListener("click", () => {
  searchInput.value = "";
  renderFeed();
  searchInput.focus();
});
$("post-form").addEventListener("submit", async event => {
  event.preventDefault();
  const body = bodyInput.value.trim();
  if (!body || encoder.encode(body).length > 4096) return;
  if (await mutate("/posts", "POST", "게시물을 작성했어요.", { body, privatePost: $<HTMLSelectElement>("post-visibility").value === "private" })) {
    bodyInput.value = "";
    updateComposer();
  }
});
$("follow-form").addEventListener("submit", async event => {
  event.preventDefault();
  const input = $<HTMLInputElement>("follow-id");
  const value = input.value.trim();
  const id = Number(value);
  if (!/^[1-9][0-9]*$/.test(value) || !Number.isSafeInteger(id)) {
    notify("올바른 사용자 ID를 입력해 주세요.", true);
    return;
  }
  if (await changeFollow(id, true)) input.value = "";
});
document.querySelectorAll<HTMLButtonElement>("[data-filter]").forEach(item => {
  item.addEventListener("click", () => switchFilter(item.dataset.filter as Filter));
});

readStorage();
renderAccount();
renderFeed();
void api<{ ready: boolean }>("/health").then(value => setStatus(value.ready)).catch(() => setStatus(false));
void loadCryptoInfo();
try {
  const id = localStorage.getItem(activeKey);
  const account = saved.find(item => String(item.id) === id);
  if (account) void activate(account.token);
} catch { /* storage is optional */ }
