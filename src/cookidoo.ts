// Cookidoo client: app-style login and authenticated API requests.
// Login flow and constants follow miaucl/cookidoo-api (MIT,
// https://github.com/miaucl/cookidoo-api, cookidoo_api/cookidoo.py and const.py).

import { createHash, randomBytes } from "node:crypto";

const CIAM_BASE_URL = "https://ciam.prod.cookidoo.vorwerk-digital.com";
const OIDC_DISCOVERY_URL = `${CIAM_BASE_URL}/.well-known/openid-configuration`;
const CIAM_LOGIN_SRV_URL = `${CIAM_BASE_URL}/login-srv/login`;
const OAUTH_CLIENT_ID = "mobile-android";
const OAUTH_REDIRECT_URI = "com.vorwerk.cookidoo://code-grant";
const OAUTH_SCOPE = "openid profile email offline offline_access";
// The login is served behind Cloudflare and needs a browser-like User-Agent.
const LOGIN_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36";
const EXPIRY_MARGIN_MS = 60_000;
const MAX_REDIRECTS = 10;

export const FULL_VIEW_ACCEPT = "application/vnd.vorwerk.customer-recipe.full+json";

export type LoginStage = "discovery" | "login-page" | "credentials" | "token" | "refresh";

// Letters, digits, - and _ only: real ids are 26 characters of [0-9A-Z].
export const RECIPE_ID = /^[A-Za-z0-9_-]{1,64}$/;

// Every outside call gets a timeout, so a stalled answer cannot hold the shared
// login/refresh lock (and the tools of a warm instance) for Node's default 5 minutes.
const LOGIN_TIMEOUT_MS = 10_000;
const API_TIMEOUT_MS = 20_000;
const UPLOAD_TIMEOUT_MS = 30_000;

async function timed(call: (signal: AbortSignal) => Promise<Response>, ms: number, stage: LoginStage | ImageStage | "api", what: string): Promise<Response> {
  try {
    return await call(AbortSignal.timeout(ms));
  } catch (e) {
    if (e instanceof Error && e.name === "TimeoutError") throw new CookidooError(stage, 0, `${what} did not answer within ${ms / 1000} s`);
    throw e;
  }
}

export type ImageStage = "image-signature" | "image-upload";

// Image upload as the web editor does it (flow from miaucl/cookidoo-api, MIT:
// upload_custom_recipe_image): Cookidoo signs the upload, Cloudinary stores it.
const IMAGE_UPLOAD_URL = "https://api-eu.cloudinary.com/v1_1/vorwerk-users-gc/image/upload";
const IMAGE_UPLOAD_API_KEY = "993585863591145";
const IMAGE_UPLOAD_PRESET = "prod-customer-recipe-signed";
const IMAGE_PATH = /^(?:prod|nonprod)\/img\/customer-recipe\/[A-Za-z0-9_-]+\.(?:bmp|jpe|jpeg|jpg|png)$/;

export class CookidooError extends Error {
  constructor(
    readonly stage: LoginStage | ImageStage | "api",
    readonly status: number,
    message: string,
    readonly body?: string,
    readonly moderated = false,
  ) {
    super(message);
    this.name = "CookidooError";
  }
}

export interface CookidooConfig {
  email: string;
  password: string;
  country: string;
  locale: string;
}

interface Tokens {
  accessToken: string;
  refreshToken: string | undefined;
  expiresAt: number;
}

interface OidcConfig {
  authorization_endpoint: string;
  token_endpoint: string;
}

// Minimal cookie jar: name=value per host, enough for the CIAM redirect chain.
class CookieJar {
  private readonly hosts = new Map<string, Map<string, string>>();

  store(url: string, res: Response): void {
    const host = new URL(url).host;
    const jar = this.hosts.get(host) ?? new Map<string, string>();
    for (const cookie of res.headers.getSetCookie()) {
      const pair = cookie.split(";", 1)[0] ?? "";
      const eq = pair.indexOf("=");
      if (eq > 0) jar.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
    }
    this.hosts.set(host, jar);
  }

  header(url: string): string {
    const jar = this.hosts.get(new URL(url).host);
    return jar ? [...jar].map(([k, v]) => `${k}=${v}`).join("; ") : "";
  }
}

function base64url(buf: Buffer): string {
  return buf.toString("base64url");
}

function snippet(text: string): string {
  return text.slice(0, 300);
}

export function extractRequestId(html: string): string | undefined {
  const match =
    /<input[^>]*name=["']requestId["'][^>]*value=["']([^"']+)["']/i.exec(html) ??
    /<input[^>]*value=["']([0-9a-f-]{36})["'][^>]*name=["']requestId["']/i.exec(html);
  return match?.[1];
}

export class CookidooClient {
  private tokens: Tokens | undefined;
  private oidc: OidcConfig | undefined;
  private inflight: Promise<void> | undefined;

  constructor(private readonly cfg: CookidooConfig) {}

  get baseUrl(): string {
    return `https://cookidoo.${this.cfg.country}`;
  }

  recipeUrl(id: string): string {
    return `${this.baseUrl}/${this.recipePath(id)}`;
  }

  // Path of one recipe. Refuses ids that could leave created-recipes ("..", "/", "%", "?"):
  // Cookidoo ids look like 01M8MB4S19KVM19CN44Y6EMQYH.
  private recipePath(id: string): string {
    if (!RECIPE_ID.test(id)) throw new CookidooError("api", 0, `Not a recipe id: ${JSON.stringify(id.slice(0, 40))}`);
    return `created-recipes/${this.cfg.locale}/${encodeURIComponent(id)}`;
  }

  // POST a blank Created Recipe and return its id.
  async createRecipe(name: string): Promise<string> {
    const { data } = await this.request("POST", `created-recipes/${this.cfg.locale}`, { body: { recipeName: name } });
    const id = asRecord(data)?.recipeId;
    if (typeof id !== "string" || !id) throw new CookidooError("api", 200, "Create returned no recipeId");
    return id;
  }

  async patchRecipe(id: string, fields: PatchFields): Promise<void> {
    await this.request("PATCH", this.recipePath(id), { body: toPatchBody(fields) });
  }

  // Upload a JPEG/PNG and return its Cookidoo image path (prod/img/customer-recipe/<id>.jpg).
  // The upload alone does not attach it; PATCH the path as `image`.
  async uploadImage(bytes: Uint8Array<ArrayBuffer>, contentType: string): Promise<string> {
    const timestamp = Math.floor(Date.now() / 1000);
    let signature: unknown;
    try {
      const { data } = await this.request("POST", `created-recipes/${this.cfg.locale}/image/signature`, { body: { timestamp, source: "uw" } });
      signature = asRecord(data)?.signature;
    } catch (e) {
      if (e instanceof CookidooError) throw new CookidooError("image-signature", e.status, `Cookidoo did not sign the image upload: ${e.message}`, e.body);
      throw e;
    }
    if (typeof signature !== "string") throw new CookidooError("image-signature", 200, "Cookidoo returned no image upload signature");

    const form = new FormData();
    form.set("api_key", IMAGE_UPLOAD_API_KEY);
    form.set("timestamp", String(timestamp));
    form.set("source", "uw");
    form.set("upload_preset", IMAGE_UPLOAD_PRESET);
    form.set("file", new Blob([bytes], { type: contentType }), "image");
    form.set("signature", signature);
    const res = await timed((signal) => fetch(IMAGE_UPLOAD_URL, { method: "POST", body: form, signal }), UPLOAD_TIMEOUT_MS, "image-upload", "The image upload");
    const text = await res.text();
    if (!res.ok) throw new CookidooError("image-upload", res.status, `The image upload was rejected (${res.status})`, snippet(text));
    let uploaded: Record<string, unknown> | undefined;
    try {
      uploaded = asRecord(JSON.parse(text));
    } catch {
      // handled below
    }
    const path = `${String(uploaded?.public_id ?? "")}.${String(uploaded?.format ?? "")}`;
    if (!IMAGE_PATH.test(path)) throw new CookidooError("image-upload", res.status, `The image upload returned an unexpected path: ${path}`);
    return path;
  }

  // Deletes exactly one Created Recipe. The tool confirms the name first.
  async deleteRecipe(id: string): Promise<void> {
    await this.request("DELETE", this.recipePath(id));
  }

  async getRecipe(id: string): Promise<Recipe> {
    const { data } = await this.request("GET", this.recipePath(id), { accept: FULL_VIEW_ACCEPT });
    const body = asRecord(data);
    if (!body || !(asRecord(body.recipeContent) || "instructions" in body || "recipeInstructions" in body)) {
      throw new CookidooError("api", 200, `The recipe ${id} came back without recipe content`);
    }
    return normalizeRecipe(data, id);
  }

  async listRecipes(): Promise<{ items: RecipeSummary[]; limit?: number }> {
    const { data } = await this.request("GET", `created-recipes/${this.cfg.locale}`, { accept: FULL_VIEW_ACCEPT });
    const body = asRecord(data);
    if (!Array.isArray(body?.items)) throw new CookidooError("api", 200, "The recipe list came back without an items list");
    const items = body.items;
    const limit = asRecord(body?.meta)?.recipeLimit;
    return {
      items: items.map((raw) => {
        const r = asRecord(raw) ?? {};
        const id = String(r.recipeId ?? "");
        return { id, name: String(asRecord(r.recipeContent)?.name ?? ""), modifiedAt: typeof r.modifiedAt === "string" ? r.modifiedAt : undefined, url: this.recipeUrl(id) };
      }),
      limit: typeof limit === "number" ? limit : undefined,
    };
  }

  // Authenticated JSON request against https://cookidoo.<country>/<path>.
  // DELETE is used only by deleteRecipe, which deletes one recipe by id.
  private async request(method: "GET" | "POST" | "PATCH" | "DELETE", path: string, opts: { body?: unknown; accept?: string } = {}): Promise<{ status: number; data: unknown }> {
    await this.ensureToken();
    let res = await this.send(method, path, opts);
    if (res.status === 401) {
      await this.renew();
      res = await this.send(method, path, opts);
    }
    const text = await res.text();
    if (!res.ok) {
      const moderated = /moderation/i.test(text);
      throw new CookidooError(
        "api",
        res.status,
        moderated ? "Cookidoo rejected the text: it has not passed text moderation" : `${method} ${path} failed (${res.status})`,
        snippet(text),
        moderated,
      );
    }
    // A 2xx that is not JSON (a login or challenge page, say) must not read as "nothing there".
    let data: unknown;
    try {
      data = text ? JSON.parse(text) : undefined;
    } catch {
      throw new CookidooError("api", res.status, `${method} ${path} answered with something other than JSON`, snippet(text));
    }
    return { status: res.status, data };
  }

  private send(method: string, path: string, opts: { body?: unknown; accept?: string }): Promise<Response> {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.tokens?.accessToken ?? ""}`,
      Accept: opts.accept ?? "application/json",
    };
    if (opts.body !== undefined) headers["Content-Type"] = "application/json";
    const url = `${this.baseUrl}/${path.replace(/^\//, "")}`;
    const body = opts.body === undefined ? undefined : JSON.stringify(opts.body);
    // No silent redirects: a redirect to a login page would otherwise come back as a 200 page.
    return timed((signal) => fetch(url, { method, headers, body, redirect: "manual", signal }), API_TIMEOUT_MS, "api", `${method} ${path}`);
  }

  private async ensureToken(): Promise<void> {
    if (this.tokens && Date.now() < this.tokens.expiresAt - EXPIRY_MARGIN_MS) return;
    await this.renew();
  }

  // One refresh or login at a time per instance: the refresh token rotates,
  // so a second concurrent refresh could be rejected.
  private renew(): Promise<void> {
    this.inflight ??= this.refreshOrLogin().finally(() => {
      this.inflight = undefined;
    });
    return this.inflight;
  }

  private async refreshOrLogin(): Promise<void> {
    if (this.tokens?.refreshToken) {
      try {
        await this.refresh(this.tokens.refreshToken);
        return;
      } catch {
        this.tokens = undefined;
      }
    }
    await this.login();
  }

  private async discovery(): Promise<OidcConfig> {
    if (this.oidc) return this.oidc;
    const res = await timed((signal) => fetch(OIDC_DISCOVERY_URL, { headers: { "User-Agent": LOGIN_USER_AGENT }, signal }), LOGIN_TIMEOUT_MS, "discovery", "OIDC discovery");
    if (!res.ok) throw new CookidooError("discovery", res.status, "OIDC discovery failed", snippet(await res.text()));
    const json = (await res.json()) as Partial<OidcConfig>;
    if (!json.authorization_endpoint || !json.token_endpoint) {
      throw new CookidooError("discovery", res.status, "OIDC discovery document is missing endpoints");
    }
    this.oidc = { authorization_endpoint: json.authorization_endpoint, token_endpoint: json.token_endpoint };
    return this.oidc;
  }

  private async login(): Promise<void> {
    const oidc = await this.discovery();
    const jar = new CookieJar();
    const verifier = base64url(randomBytes(48));
    const challenge = base64url(createHash("sha256").update(verifier).digest());
    const state = base64url(randomBytes(12));

    const authorize = new URL(oidc.authorization_endpoint);
    authorize.search = new URLSearchParams({
      response_type: "code",
      client_id: OAUTH_CLIENT_ID,
      redirect_uri: OAUTH_REDIRECT_URI,
      market: this.cfg.country,
      scope: OAUTH_SCOPE,
      state,
      code_challenge: challenge,
      code_challenge_method: "S256",
      ui_locales: this.cfg.locale,
    }).toString();

    // Reach the CIAM login form, following redirects and keeping cookies.
    let url = authorize.toString();
    let page: Response | undefined;
    for (let i = 0; i < MAX_REDIRECTS; i++) {
      const res = await timed(
        (signal) => fetch(url, { redirect: "manual", headers: { "User-Agent": LOGIN_USER_AGENT, Cookie: jar.header(url) }, signal }),
        LOGIN_TIMEOUT_MS,
        "login-page",
        "The CIAM login page",
      );
      jar.store(url, res);
      const location = res.headers.get("location");
      if (res.status >= 300 && res.status < 400 && location) {
        url = new URL(location, url).toString();
        assertLoginPageOrigin(url);
        continue;
      }
      page = res;
      break;
    }
    if (!page || page.status !== 200) {
      throw new CookidooError("login-page", page?.status ?? 0, "Could not reach the CIAM login page", page ? snippet(await page.text()) : undefined);
    }
    const requestId = extractRequestId(await page.text());
    if (!requestId) throw new CookidooError("login-page", 200, "Could not find requestId on the login page");

    // Submit credentials and follow the redirect chain until the app redirect URI.
    url = CIAM_LOGIN_SRV_URL;
    let method = "POST";
    let body: string | undefined = new URLSearchParams({
      requestId,
      username: this.cfg.email,
      password: this.cfg.password,
    }).toString();
    let code: string | undefined;
    let lastStatus = 0;
    for (let i = 0; i < MAX_REDIRECTS; i++) {
      const headers: Record<string, string> = { "User-Agent": LOGIN_USER_AGENT, Cookie: jar.header(url) };
      if (body) headers["Content-Type"] = "application/x-www-form-urlencoded";
      const res = await timed((signal) => fetch(url, { method, headers, body, redirect: "manual", signal }), LOGIN_TIMEOUT_MS, "credentials", "The CIAM login");
      jar.store(url, res);
      lastStatus = res.status;
      const location = res.headers.get("location");
      if (!(res.status >= 300 && res.status < 400 && location)) break;
      if (location.startsWith(OAUTH_REDIRECT_URI)) {
        const query = new URL(location).searchParams;
        if (query.get("state") !== state) throw new CookidooError("credentials", res.status, "OAuth state mismatch");
        code = query.get("code") ?? undefined;
        break;
      }
      url = new URL(location, url).toString();
      assertCiamOrigin(url, "credentials");
      method = "GET";
      body = undefined;
    }
    if (!code) {
      throw new CookidooError("credentials", lastStatus, "Login rejected: no authorization code (check email and password, or the login was blocked)");
    }

    const res = await timed((signal) => fetch(oidc.token_endpoint, {
      signal,
      method: "POST",
      headers: { "User-Agent": LOGIN_USER_AGENT, "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        redirect_uri: OAUTH_REDIRECT_URI,
        code_verifier: verifier,
        client_id: OAUTH_CLIENT_ID,
      }).toString(),
    }), LOGIN_TIMEOUT_MS, "token", "The token exchange");
    if (!res.ok) throw new CookidooError("token", res.status, "Token exchange failed", snippet(await res.text()));
    this.applyTokens((await res.json()) as Record<string, unknown>, "token");
  }

  private async refresh(refreshToken: string): Promise<void> {
    const oidc = await this.discovery();
    const res = await timed((signal) => fetch(oidc.token_endpoint, {
      signal,
      method: "POST",
      headers: { "User-Agent": LOGIN_USER_AGENT, "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: refreshToken,
        client_id: OAUTH_CLIENT_ID,
      }).toString(),
    }), LOGIN_TIMEOUT_MS, "refresh", "The token refresh");
    if (!res.ok) throw new CookidooError("refresh", res.status, "Token refresh failed");
    this.applyTokens((await res.json()) as Record<string, unknown>, "refresh");
  }

  private applyTokens(payload: Record<string, unknown>, stage: LoginStage): void {
    const accessToken = payload.access_token;
    if (typeof accessToken !== "string") throw new CookidooError(stage, 200, "Unexpected token response");
    const refreshToken = typeof payload.refresh_token === "string" ? payload.refresh_token : this.tokens?.refreshToken;
    const expiresIn = typeof payload.expires_in === "number" ? payload.expires_in : 43200;
    this.tokens = { accessToken, refreshToken, expiresAt: Date.now() + expiresIn * 1000 };
  }
}

// The authorize endpoint redirects to the regional login page (e.g.
// https://eu.login.vorwerk.com/ciam/login), whose form posts back to CIAM.
function assertLoginPageOrigin(url: string): void {
  const { protocol, host, origin } = new URL(url);
  if (protocol === "https:" && (origin === CIAM_BASE_URL || host.endsWith(".login.vorwerk.com"))) return;
  throw new CookidooError("login-page", 0, `Login flow redirected to an unexpected host: ${origin}`);
}

// After credentials are sent, the redirect chain must stay on CIAM.
function assertCiamOrigin(url: string, stage: LoginStage): void {
  if (new URL(url).origin !== CIAM_BASE_URL) {
    throw new CookidooError(stage, 0, `Login flow redirected off the CIAM host: ${new URL(url).origin}`);
  }
}

export interface RecipeAnnotation {
  type: string;
  // MODE annotations carry the mode name ("dough", "turbo", …).
  name?: string;
  // Absent for modes without values (rice_cooker).
  data?: Record<string, unknown>;
  position: { offset: number; length: number };
}

export interface RecipeStep {
  text: string;
  annotations: RecipeAnnotation[];
}

export interface RecipeYield {
  value: number;
  unitText: string;
}

export interface Recipe {
  id: string;
  name: string;
  ingredients: string[];
  steps: RecipeStep[];
  tools: string[];
  prepTime?: number;
  cookTime?: number;
  totalTime?: number;
  yield?: RecipeYield;
  hints?: string;
  // Image URL or path as Cookidoo returns it.
  image?: string;
  // false when the response carried step text only (flattened website shape)
  hasAnnotations: boolean;
}

export interface RecipeSummary {
  id: string;
  name: string;
  modifiedAt?: string;
  url: string;
}

export interface PatchFields {
  ingredients?: string[];
  steps?: RecipeStep[];
  tools?: string[];
  prepTime?: number;
  cookTime?: number;
  totalTime?: number;
  yield?: RecipeYield;
  hints?: string;
  // Cookidoo image path from uploadImage.
  image?: string;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;
}

function textOf(value: unknown): string {
  if (typeof value === "string") return value;
  const text = asRecord(value)?.text;
  return typeof text === "string" ? text : "";
}

function numberOf(value: unknown): number | undefined {
  return typeof value === "number" ? value : undefined;
}

export function toPatchBody(fields: PatchFields): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  if (fields.ingredients) body.ingredients = fields.ingredients.map((text) => ({ type: "INGREDIENT", text }));
  if (fields.steps) body.instructions = fields.steps.map((s) => ({ type: "STEP", text: s.text, annotations: s.annotations }));
  for (const key of ["tools", "prepTime", "cookTime", "totalTime", "yield", "hints"] as const) {
    if (fields[key] !== undefined) body[key] = fields[key];
  }
  if (fields.image !== undefined) {
    body.image = fields.image;
    body.isImageOwnedByUser = true;
  }
  return body;
}

function normalizeAnnotation(raw: unknown): RecipeAnnotation | undefined {
  const a = asRecord(raw);
  const pos = asRecord(a?.position);
  if (!a || typeof a.type !== "string" || !pos) return undefined;
  const data = { ...(asRecord(a.data) ?? {}) };
  // The full view returns an ingredient chip's description as {text, annotations}.
  if (a.type === "INGREDIENT" && data.description !== undefined) data.description = textOf(data.description);
  return {
    type: a.type,
    // MODE annotations need their name to be decoded back into a mode part.
    ...(typeof a.name === "string" ? { name: a.name } : {}),
    data,
    position: { offset: Number(pos.offset), length: Number(pos.length) },
  };
}

// Normalise the full-view/PATCH shape ({ingredients, instructions, tools}) and
// the flattened website shape ({recipeIngredient, recipeInstructions, tool}).
export function normalizeRecipe(raw: unknown, id: string): Recipe {
  const top = asRecord(raw) ?? {};
  const c = asRecord(top.recipeContent) ?? top;
  const ingredients = (Array.isArray(c.ingredients) ? c.ingredients : Array.isArray(c.recipeIngredient) ? c.recipeIngredient : []).map(textOf);
  const rawSteps: unknown[] = Array.isArray(c.instructions) ? c.instructions : Array.isArray(c.recipeInstructions) ? c.recipeInstructions : [];
  let hasAnnotations = rawSteps.length > 0;
  const steps = rawSteps.map((s) => {
    const step = asRecord(s);
    if (!step || !Array.isArray(step.annotations)) hasAnnotations = false;
    const annotations = Array.isArray(step?.annotations) ? step.annotations.map(normalizeAnnotation).filter((a) => a !== undefined) : [];
    return { text: textOf(s), annotations };
  });
  const tools = (Array.isArray(c.tools) ? c.tools : Array.isArray(c.tool) ? c.tool : []).map(String);
  const y = asRecord(c.yield) ?? asRecord(c.recipeYield);
  const hints = Array.isArray(c.hints) ? c.hints.map(String).join("\n") : typeof c.hints === "string" ? c.hints : undefined;
  return {
    id: typeof top.recipeId === "string" ? top.recipeId : id,
    name: typeof c.name === "string" ? c.name : "",
    ingredients,
    steps,
    tools,
    prepTime: numberOf(c.prepTime),
    cookTime: numberOf(c.cookTime),
    totalTime: numberOf(c.totalTime),
    yield: y && typeof y.value === "number" ? { value: y.value, unitText: String(y.unitText ?? "") } : undefined,
    hints,
    ...(typeof c.image === "string" && c.image ? { image: c.image } : {}),
    hasAnnotations,
  };
}
