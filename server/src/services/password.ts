import crypto from "node:crypto"

const SCRYPT_N = 16384
const SCRYPT_R = 8
const SCRYPT_P = 1
const SCRYPT_KEYLEN = 64
const SCRYPT_MAXMEM = 32 * 1024 * 1024

function scryptAsync(
  password: string,
  salt: string,
  keylen: number,
  options: crypto.ScryptOptions,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, keylen, options, (err, derivedKey) => {
      if (err) reject(err)
      else resolve(derivedKey)
    })
  })
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString("hex")
  const derived = await scryptAsync(password, salt, SCRYPT_KEYLEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
    maxmem: SCRYPT_MAXMEM,
  })
  return `scrypt$N=${SCRYPT_N},r=${SCRYPT_R},p=${SCRYPT_P},maxmem=${SCRYPT_MAXMEM}$${salt}$${derived.toString("hex")}`
}

export async function verifyPassword(
  password: string,
  storedHash: string,
): Promise<boolean> {
  const parts = storedHash.split("$")
  if (parts.length !== 4 || parts[0] !== "scrypt") return false
  const paramsRaw = parts[1] ?? ""
  const salt = parts[2] ?? ""
  const expectedHex = parts[3] ?? ""
  if (!salt || !expectedHex) return false

  const params = Object.fromEntries(
    paramsRaw.split(",").map((kv) => {
      const [k, v] = kv.split("=")
      return [k, Number(v)]
    }),
  )
  const N = params.N || SCRYPT_N
  const r = params.r || SCRYPT_R
  const p = params.p || SCRYPT_P
  const maxmem = params.maxmem || SCRYPT_MAXMEM
  const expectedBuf = Buffer.from(expectedHex, "hex")
  if (!expectedBuf.length) return false

  const derived = await scryptAsync(password, salt, expectedBuf.length, {
    N,
    r,
    p,
    maxmem,
  })
  if (derived.length !== expectedBuf.length) return false
  return crypto.timingSafeEqual(derived, expectedBuf)
}
