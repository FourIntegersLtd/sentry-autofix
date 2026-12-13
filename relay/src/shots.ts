// Report screenshots: checked, kept 30 days in Workers KV under
// "<report name>/<128-bit random hex>", and served at GET /shot/<key>. The key
// is the only thing that protects an image.

// The part of Workers KV the relay uses.
export interface ShotStore {
  put(key: string, value: Uint8Array, options: { expirationTtl: number; metadata: { type: string } }): Promise<void>;
  getWithMetadata(
    key: string,
    type: "arrayBuffer",
  ): Promise<{ value: ArrayBuffer | null; metadata: { type?: string } | null }>;
}

const MAX_SHOTS = 3;
const MAX_SHOT_BYTES = 2 * 1024 * 1024;
const SHOT_TTL_SECONDS = 30 * 24 * 60 * 60;
const BASE64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
const SHOT_PATH = /^\/shot\/([A-Za-z0-9_-]{1,64})\/([0-9a-f]{32})$/;

// Each allowed type, and the bytes its file must start with (null: any byte).
const SIGNATURES: Record<string, (number | null)[]> = {
  "image/png": [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  "image/jpeg": [0xff, 0xd8, 0xff],
  // "RIFF", 4 bytes of size, "WEBP"
  "image/webp": [0x52, 0x49, 0x46, 0x46, null, null, null, null, 0x57, 0x45, 0x42, 0x50],
};

export interface Shot {
  type: string;
  bytes: Uint8Array;
}

// The report's screenshots, decoded and checked, or why they were refused.
export function parseShots(value: unknown): Shot[] | string {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) return "screenshots must be a list";
  if (value.length > MAX_SHOTS) return `at most ${MAX_SHOTS} screenshots`;
  const shots: Shot[] = [];
  for (const [i, item] of value.entries()) {
    const n = i + 1;
    const { type, data } = (item ?? {}) as { type?: unknown; data?: unknown };
    if (typeof type !== "string" || !Object.hasOwn(SIGNATURES, type)) return `screenshot ${n}: type must be png, jpeg or webp`;
    if (typeof data !== "string" || !data) return `screenshot ${n}: not base64`;
    // Checked before decoding, so an oversized string is never decoded.
    if (data.length > Math.ceil(MAX_SHOT_BYTES / 3) * 4 + 4) return `screenshot ${n}: larger than 2 MB`;
    if (!BASE64.test(data)) return `screenshot ${n}: not base64`;
    const bytes = decodeBase64(data);
    if (bytes.length > MAX_SHOT_BYTES) return `screenshot ${n}: larger than 2 MB`;
    const signature = SIGNATURES[type];
    if (bytes.length < signature.length || signature.some((b, j) => b !== null && bytes[j] !== b)) {
      return `screenshot ${n}: not a ${type.slice(6)} file`;
    }
    shots.push({ type, bytes });
  }
  return shots;
}

// The runtime's native decoder where it has one: a per-byte callback over 2 MB
// costs far more CPU than a Worker may spend.
function decodeBase64(data: string): Uint8Array {
  const native = (Uint8Array as { fromBase64?: (text: string) => Uint8Array }).fromBase64;
  if (native) return native(data);
  const raw = atob(data);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

export function shotKey(name: string): string {
  const raw = crypto.getRandomValues(new Uint8Array(16));
  return `${name}/${Array.from(raw, (b) => b.toString(16).padStart(2, "0")).join("")}`;
}

export async function storeShots(store: ShotStore, keys: string[], shots: Shot[]): Promise<void> {
  await Promise.all(
    shots.map(({ type, bytes }, i) =>
      store.put(keys[i], bytes, { expirationTtl: SHOT_TTL_SECONDS, metadata: { type } }),
    ),
  );
}

export async function serveShot(store: ShotStore, path: string): Promise<Response> {
  const match = path.match(SHOT_PATH);
  if (!match) return new Response("not found", { status: 404 });
  const { value, metadata } = await store.getWithMetadata(`${match[1]}/${match[2]}`, "arrayBuffer");
  const type = metadata?.type;
  if (!value || typeof type !== "string" || !Object.hasOwn(SIGNATURES, type)) {
    return new Response("not found", { status: 404 });
  }
  return new Response(value, {
    headers: {
      "Content-Type": type,
      "Cache-Control": "private, max-age=86400",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'",
    },
  });
}
