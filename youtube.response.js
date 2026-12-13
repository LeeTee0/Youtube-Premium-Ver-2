/* =========================================================================
 * YouTubeAdvertiseInfo - bản đã sửa (v1.2)
 * Chặn quảng cáo YouTube + mở PiP/phát nền + dịch lyric/phụ đề
 * Surge / Loon / QuantumultX / Shadowrocket
 * ========================================================================= */

/* ------------------------------ BASE64 ------------------------------ */
const BASE64_ALPHABET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const BASE64_LOOKUP = (() => {
  const t = new Int16Array(256).fill(-1);
  for (let i = 0; i < BASE64_ALPHABET.length; i++) t[BASE64_ALPHABET.charCodeAt(i)] = i;
  return t;
})();

function base64Decode(str) {
  const out = new Uint8Array((str.length * 3) >> 2);
  let outLen = 0, buffer = 0, state = 0;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    if (ch === 13 || ch === 10 || ch === 32 || ch === 9) continue;
    if (ch === 61) continue; /* FIX: bỏ qua '=' padding */
    const code = BASE64_LOOKUP[ch & 0xff];
    if (code === -1) throw new Error("chuỗi base64 không hợp lệ.");
    switch (state) {
      case 0: buffer = code; state = 1; break;
      case 1: out[outLen++] = (buffer << 2) | ((code & 48) >> 4); buffer = code; state = 2; break;
      case 2: out[outLen++] = ((buffer & 15) << 4) | ((code & 60) >> 2); buffer = code; state = 3; break;
      case 3: out[outLen++] = ((buffer & 3) << 6) | code; state = 0; break;
    }
  }
  if (state === 1) throw new Error("chuỗi base64 không hợp lệ.");
  return out.subarray(0, outLen);
}

function base64Encode(bytes) {
  let result = "", buffer = 0, state = 0;
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    switch (state) {
      case 0: result += BASE64_ALPHABET[b >> 2]; buffer = (b & 3) << 4; state = 1; break;
      case 1: result += BASE64_ALPHABET[buffer | (b >> 4)]; buffer = (b & 15) << 2; state = 2; break;
      case 2: result += BASE64_ALPHABET[buffer | (b >> 6)]; result += BASE64_ALPHABET[b & 63]; state = 0; break;
    }
  }
  if (state) { result += BASE64_ALPHABET[buffer]; result += "="; if (state === 1) result += "="; }
  return result;
}

/* --------------------------- UNKNOWN FIELD --------------------------- */
var UnknownFieldHandler;
(function (U) {
  U.symbol = Symbol.for("protobuf-ts/unknown");
  U.onRead = (typeName, target, fieldNo, wireType, data) => {
    const list = isMessage(target) ? target[U.symbol] : (target[U.symbol] = []);
    list.push({ no: fieldNo, wireType, data });
  };
  U.onWrite = (typeName, source, writer) => {
    for (const { no, wireType, data } of U.list(source)) writer.tag(no, wireType).raw(data);
  };
  U.list = (message, fieldNo) => {
    if (isMessage(message)) {
      const arr = message[U.symbol];
      return fieldNo ? arr.filter((f) => f.no === fieldNo) : arr;
    }
    return [];
  };
  U.last = (message, fieldNo) => U.list(message, fieldNo).slice(-1)[0];
  function isMessage(t) { return t && Array.isArray(t[U.symbol]); }
})(UnknownFieldHandler || (UnknownFieldHandler = {}));

/* ------------------------------ WIRE TYPE ------------------------------ */
var WireType;
(function (W) {
  W[(W.Varint = 0)] = "Varint";
  W[(W.Bit64 = 1)] = "Bit64";
  W[(W.LengthDelimited = 2)] = "LengthDelimited";
  W[(W.StartGroup = 3)] = "StartGroup";
  W[(W.EndGroup = 4)] = "EndGroup";
  W[(W.Bit32 = 5)] = "Bit32";
})(WireType || (WireType = {}));

/* --------------------------- VARINT / LONG --------------------------- */
const TWO_32 = 4294967296;
const SIGN_BIT = 2147483648;
const INT_RE = /^-?[0-9]+$/;

function readVarint64() {
  let lo = 0, hi = 0;
  for (let shift = 0; shift < 28; shift += 7) {
    const b = this.buf[this.pos++];
    lo |= (b & 127) << shift;
    if (!(b & 128)) { this.assertBounds(); return [lo, hi]; }
  }
  const b0 = this.buf[this.pos++];
  lo |= (b0 & 15) << 28;
  hi = (b0 & 112) >> 4;
  if (!(b0 & 128)) { this.assertBounds(); return [lo, hi]; }
  for (let shift = 3; shift <= 31; shift += 7) {
    const b = this.buf[this.pos++];
    hi |= (b & 127) << shift;
    if (!(b & 128)) { this.assertBounds(); return [lo, hi]; }
  }
  throw new Error("invalid varint");
}

function readVarint32() {
  let b = this.buf[this.pos++];
  let value = b & 127;
  if (!(b & 128)) { this.assertBounds(); return value; }
  b = this.buf[this.pos++];
  value |= (b & 127) << 7;
  if (!(b & 128)) { this.assertBounds(); return value; }
  b = this.buf[this.pos++];
  value |= (b & 127) << 14;
  if (!(b & 128)) { this.assertBounds(); return value; }
  b = this.buf[this.pos++];
  value |= (b & 127) << 21;
  if (!(b & 128)) { this.assertBounds(); return value; }
  b = this.buf[this.pos++];
  value |= (b & 15) << 28;
  for (let i = 5; b & 128 && i < 10; i++) b = this.buf[this.pos++];
  if (b & 128) throw new Error("invalid varint");
  this.assertBounds();
  return value >>> 0;
}

function writeVarint64(lo, hi, out) {
  for (let shift = 0; shift < 28; shift += 7) {
    const part = lo >>> shift;
    const more = !!(part >>> 7) || hi !== 0;
    out.push((more ? part | 128 : part) & 255);
    if (!more) return;
  }
  const last = ((lo >>> 28) & 15) | ((hi & 7) << 4);
  const more = !!(hi >> 3);
  out.push((more ? last | 128 : last) & 255);
  if (!more) return;
  for (let shift = 3; shift < 31; shift += 7) {
    const part = hi >>> shift;
    const more2 = !!(part >>> 7);
    out.push((more2 ? part | 128 : part) & 255);
    if (!more2) return;
  }
  out.push((hi >>> 31) & 1);
}

function writeSignedVarint64(value, out) {
  if (value >= 0) {
    while (value > 127) { out.push((value & 127) | 128); value >>>= 7; }
    out.push(value);
  } else {
    for (let i = 0; i < 9; i++) { out.push((value & 127) | 128); value >>= 7; }
    out.push(1);
  }
}

function parseDecimalString(str) {
  let negative = str[0] === "-";
  if (negative) str = str.slice(1);
  const BASE = 1e6;
  let lo = 0, hi = 0;
  function readChunk(start, end) {
    const chunk = Number(str.slice(start, end));
    hi *= BASE;
    lo = lo * BASE + chunk;
    if (lo >= TWO_32) { hi += (lo / TWO_32) | 0; lo = lo % TWO_32; }
  }
  readChunk(-24, -18); readChunk(-18, -12); readChunk(-12, -6); readChunk(-6);
  return [negative, lo, hi];
}

function uint64ToString(lo, hi) {
  if (hi >>> 0 <= 2097151) return "" + (TWO_32 * hi + (lo >>> 0));
  const a1 = lo & 16777215;
  const a2 = (((lo >>> 24) | (hi << 8)) >>> 0) & 16777215;
  const a3 = (hi >> 16) & 65535;
  let low = a1 + a2 * 6777216 + a3 * 6710656;
  let mid = a2 + a3 * 8147497;
  let high = a3 * 2;
  const BASE = 1e7;
  if (low >= BASE) { mid += Math.floor(low / BASE); low %= BASE; }
  if (mid >= BASE) { high += Math.floor(mid / BASE); mid %= BASE; }
  function pad(n, isLead) { const s = n ? String(n) : ""; return isLead ? "0000000".slice(s.length) + s : s; }
  return pad(high, 0) + pad(mid, high) + pad(low, 1);
}

var N;
function detectBigInt() {
  const view = new DataView(new ArrayBuffer(8));
  N =
    globalThis.BigInt !== void 0 &&
    typeof view.getBigInt64 === "function" &&
    typeof view.getBigUint64 === "function" &&
    typeof view.setBigInt64 === "function" &&
    typeof view.setBigUint64 === "function"
      ? {
          MIN: BigInt("-9223372036854775808"), MAX: BigInt("9223372036854775807"),
          UMIN: BigInt("0"), UMAX: BigInt("18446744073709551615"),
          C: BigInt, V: view,
        }
      : void 0;
}
detectBigInt();

function assertBigInt() {
  if (!N) throw new Error("BigInt unavailable, see https://github.com/timostamm/protobuf-ts");
}

class LongBase {
  constructor(lo, hi) { this.lo = lo | 0; this.hi = hi | 0; }
  isZero() { return this.lo === 0 && this.hi === 0; }
  toNumber() {
    const n = this.hi * TWO_32 + (this.lo >>> 0);
    if (!Number.isSafeInteger(n)) throw new Error("cannot convert to safe number");
    return n;
  }
}

class Uint64 extends LongBase {
  static from(value) {
    if (N) {
      switch (typeof value) {
        case "string":
          if (value === "0") return this.ZERO;
          if (value === "") throw new Error("string không phải là số nguyên");
          value = BigInt(value);
        case "number":
          if (value === 0) return this.ZERO;
          value = BigInt(value);
        case "bigint":
          if (!value) return this.ZERO;
          if (value < N.UMIN) throw new Error("giá trị có dấu cho ulong");
          if (value > N.UMAX) throw new Error("ulong quá lớn");
          N.V.setBigUint64(0, value, true);
          return new Uint64(N.V.getInt32(0, true), N.V.getInt32(4, true));
      }
      throw new Error("unknown value " + typeof value);
    }
    switch (typeof value) {
      case "string": {
        if (value === "0") return this.ZERO;
        value = value.trim();
        if (!INT_RE.test(value)) throw new Error("chuỗi không phải là số nguyên");
        const [neg, lo, hi] = parseDecimalString(value);
        if (neg) throw new Error("giá trị có dấu cho ulong");
        return new Uint64(lo, hi);
      }
      case "number": {
        if (value === 0) return this.ZERO;
        if (!Number.isSafeInteger(value)) throw new Error("number is no integer");
        if (value < 0) throw new Error("signed value for ulong");
        return new Uint64(value, value / TWO_32);
      }
    }
    throw new Error("unknown value " + typeof value);
  }
  toString() { return N ? this.toBigInt().toString() : uint64ToString(this.lo, this.hi); }
  toBigInt() {
    assertBigInt();
    N.V.setInt32(0, this.lo, true);
    N.V.setInt32(4, this.hi, true);
    return N.V.getBigUint64(0, true);
  }
}
Uint64.ZERO = new Uint64(0, 0);

class Int64 extends LongBase {
  static from(value) {
    if (N) {
      switch (typeof value) {
        case "string":
          if (value === "0") return this.ZERO;
          if (value === "") throw new Error("chuỗi không phải là số nguyên");
          value = BigInt(value);
        case "number":
          if (value === 0) return this.ZERO;
          value = BigInt(value);
        case "bigint":
          if (!value) return this.ZERO;
          if (value < N.MIN) throw new Error("signed long quá nhỏ");
          if (value > N.MAX) throw new Error("signed long quá lớn");
          N.V.setBigInt64(0, value, true);
          return new Int64(N.V.getInt32(0, true), N.V.getInt32(4, true));
      }
      throw new Error("unknown value " + typeof value);
    }
    switch (typeof value) {
      case "string": {
        if (value === "0") return this.ZERO;
        value = value.trim();
        if (!INT_RE.test(value)) throw new Error("chuỗi không phải là số nguyên");
        const [neg, lo, hi] = parseDecimalString(value);
        if (neg) {
          if (hi > SIGN_BIT || (hi === SIGN_BIT && lo !== 0)) throw new Error("signed long too small");
        } else if (hi >= SIGN_BIT) throw new Error("signed long too large");
        const r = new Int64(lo, hi);
        return neg ? r.negate() : r;
      }
      case "number": {
        if (value === 0) return this.ZERO;
        if (!Number.isSafeInteger(value)) throw new Error("number is no integer");
        return value > 0 ? new Int64(value, value / TWO_32) : new Int64(-value, -value / TWO_32).negate();
      }
    }
    throw new Error("unknown value " + typeof value);
  }
  isNegative() { return (this.hi & SIGN_BIT) !== 0; }
  negate() {
    let hi = ~this.hi, lo = this.lo;
    if (lo) lo = ~lo + 1; else hi += 1;
    return new Int64(lo, hi);
  }
  toString() {
    if (N) return this.toBigInt().toString();
    if (this.isNegative()) { const n = this.negate(); return "-" + uint64ToString(n.lo, n.hi); }
    return uint64ToString(this.lo, this.hi);
  }
  toBigInt() {
    assertBigInt();
    N.V.setInt32(0, this.lo, true);
    N.V.setInt32(4, this.hi, true);
    return N.V.getBigInt64(0, true);
  }
}
Int64.ZERO = new Int64(0, 0);

/* ----------------------------- VALIDATORS ----------------------------- */
const F32_MAX = 34028234663852886e22;
const F32_MIN = -34028234663852886e22;
const U32_MAX = 4294967295;
const I32_MAX = 2147483647;
const I32_MIN = -2147483648;

function assertInt32(v) {
  if (typeof v !== "number") throw new Error("invalid int 32: " + typeof v);
  if (!Number.isInteger(v) || v > I32_MAX || v < I32_MIN) throw new Error("invalid int 32: " + v);
}
function assertUint32(v) {
  if (typeof v !== "number") throw new Error("invalid uint 32: " + typeof v);
  if (!Number.isInteger(v) || v > U32_MAX || v < 0) throw new Error("invalid uint 32: " + v);
}
function assertFloat32(v) {
  if (typeof v !== "number") throw new Error("invalid float 32: " + typeof v);
  if (Number.isFinite(v) && (v > F32_MAX || v < F32_MIN)) throw new Error("invalid float 32: " + v);
}
function assert(cond, msg) { if (!cond) throw new Error(msg); }

/* -------------------------- READER / WRITER -------------------------- */
const defaultReadOptions = { readUnknownField: true, readerFactory: (b) => new BinaryReader(b) };
const normalizeReadOptions = (o) => (o ? Object.assign({}, defaultReadOptions, o) : defaultReadOptions);

class BinaryReader {
  constructor(buf, textDecoder) {
    this.varint64 = readVarint64;
    this.uint32 = readVarint32;
    this.buf = buf;
    this.len = buf.length;
    this.pos = 0;
    this.view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    this.textDecoder = textDecoder ?? new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
  }
  tag() {
    const v = this.uint32();
    const no = v >>> 3, wt = v & 7;
    if (no <= 0 || wt < 0 || wt > 5) throw new Error(`thẻ không hợp lệ: ${no}/${wt}`);
    return [no, wt];
  }
  skip(wireType) {
    const start = this.pos;
    switch (wireType) {
      case WireType.Varint: while (this.buf[this.pos++] & 128); break;
      case WireType.Bit64: this.pos += 4;
      case WireType.Bit32: this.pos += 4; break;
      case WireType.LengthDelimited: this.pos += this.uint32(); break;
      case WireType.StartGroup: {
        let wt;
        while ((wt = this.tag()[1]) !== WireType.EndGroup) this.skip(wt);
        break;
      }
      default: throw new Error("cant skip wire type " + wireType);
    }
    this.assertBounds();
    return this.buf.subarray(start, this.pos);
  }
  assertBounds() { if (this.pos > this.len) throw new RangeError("premature EOF"); }
  int32() { return this.uint32() | 0; }
  sint32() { const v = this.uint32(); return (v >>> 1) ^ -(v & 1); }
  int64() { return new Int64(...this.varint64()); }
  uint64() { return new Uint64(...this.varint64()); }
  sint64() {
    let [lo, hi] = this.varint64();
    const mask = -(lo & 1);
    lo = ((lo >>> 1) | ((hi & 1) << 31)) ^ mask;
    hi = (hi >>> 1) ^ mask;
    return new Int64(lo, hi);
  }
  bool() { const [lo, hi] = this.varint64(); return lo !== 0 || hi !== 0; }
  fixed32() { return this.view.getUint32((this.pos += 4) - 4, true); }
  sfixed32() { return this.view.getInt32((this.pos += 4) - 4, true); }
  fixed64() { return new Uint64(this.sfixed32(), this.sfixed32()); }
  sfixed64() { return new Int64(this.sfixed32(), this.sfixed32()); }
  float() { return this.view.getFloat32((this.pos += 4) - 4, true); }
  double() { return this.view.getFloat64((this.pos += 8) - 8, true); }
  bytes() {
    const n = this.uint32(), start = this.pos;
    this.pos += n;
    this.assertBounds();
    return this.buf.subarray(start, start + n);
  }
  string() { return this.textDecoder.decode(this.bytes()); }
}

const defaultWriteOptions = { writeUnknownFields: true, writerFactory: () => new BinaryWriter() };
const normalizeWriteOptions = (o) => (o ? Object.assign({}, defaultWriteOptions, o) : defaultWriteOptions);

class BinaryWriter {
  constructor(textEncoder) {
    this.stack = [];
    this.textEncoder = textEncoder ?? new TextEncoder();
    this.chunks = [];
    this.buf = [];
  }
  finish() {
    this.chunks.push(new Uint8Array(this.buf));
    let total = 0;
    for (let i = 0; i < this.chunks.length; i++) total += this.chunks[i].length;
    const out = new Uint8Array(total);
    let off = 0;
    for (let i = 0; i < this.chunks.length; i++) { out.set(this.chunks[i], off); off += this.chunks[i].length; }
    this.chunks = [];
    return out;
  }
  fork() {
    this.stack.push({ chunks: this.chunks, buf: this.buf });
    this.chunks = []; this.buf = [];
    return this;
  }
  join() {
    const bytes = this.finish();
    const s = this.stack.pop();
    if (!s) throw new Error("ngăn xếp fork trống");
    this.chunks = s.chunks; this.buf = s.buf;
    this.uint32(bytes.byteLength);
    this.raw(bytes);
    return this;
  }
  tag(no, wt) { return this.uint32(((no << 3) | wt) >>> 0); }
  raw(bytes) {
    if (this.buf.length) { this.chunks.push(new Uint8Array(this.buf)); this.buf = []; }
    this.chunks.push(bytes);
    return this;
  }
  uint32(v) {
    assertUint32(v);
    while (v > 127) { this.buf.push((v & 127) | 128); v >>>= 7; }
    this.buf.push(v);
    return this;
  }
  int32(v) { assertInt32(v); writeSignedVarint64(v, this.buf); return this; }
  bool(v) { this.buf.push(v ? 1 : 0); return this; }
  bytes(v) { this.uint32(v.byteLength); return this.raw(v); }
  string(v) { const b = this.textEncoder.encode(v); this.uint32(b.byteLength); return this.raw(b); }
  float(v) {
    assertFloat32(v);
    const b = new Uint8Array(4);
    new DataView(b.buffer).setFloat32(0, v, true);
    return this.raw(b);
  }
  double(v) {
    const b = new Uint8Array(8);
    new DataView(b.buffer).setFloat64(0, v, true);
    return this.raw(b);
  }
  fixed32(v) {
    assertUint32(v);
    const b = new Uint8Array(4);
    new DataView(b.buffer).setUint32(0, v, true);
    return this.raw(b);
  }
  sfixed32(v) {
    assertInt32(v);
    const b = new Uint8Array(4);
    new DataView(b.buffer).setInt32(0, v, true);
    return this.raw(b);
  }
  sint32(v) {
    assertInt32(v);
    v = ((v << 1) ^ (v >> 31)) >>> 0;
    writeSignedVarint64(v, this.buf);
    return this;
  }
  sfixed64(v) {
    const b = new Uint8Array(8), dv = new DataView(b.buffer), i = Int64.from(v);
    dv.setInt32(0, i.lo, true); dv.setInt32(4, i.hi, true);
    return this.raw(b);
  }
  fixed64(v) {
    const b = new Uint8Array(8), dv = new DataView(b.buffer), u = Uint64.from(v);
    dv.setInt32(0, u.lo, true); dv.setInt32(4, u.hi, true);
    return this.raw(b);
  }
  int64(v) { const i = Int64.from(v); writeVarint64(i.lo, i.hi, this.buf); return this; }
  sint64(v) {
    const i = Int64.from(v), sign = i.hi >> 31;
    writeVarint64((i.lo << 1) ^ sign, ((i.hi << 1) | (i.lo >>> 31)) ^ sign, this.buf);
    return this;
  }
  uint64(v) { const u = Uint64.from(v); writeVarint64(u.lo, u.hi, this.buf); return this; }
}

/* ------------------------------ SCHEMA ------------------------------ */
var ScalarType;
(function (S) {
  S[(S.DOUBLE = 1)] = "DOUBLE"; S[(S.FLOAT = 2)] = "FLOAT"; S[(S.INT64 = 3)] = "INT64";
  S[(S.UINT64 = 4)] = "UINT64"; S[(S.INT32 = 5)] = "INT32"; S[(S.FIXED64 = 6)] = "FIXED64";
  S[(S.FIXED32 = 7)] = "FIXED32"; S[(S.BOOL = 8)] = "BOOL"; S[(S.STRING = 9)] = "STRING";
  S[(S.BYTES = 12)] = "BYTES"; S[(S.UINT32 = 13)] = "UINT32"; S[(S.SFIXED32 = 15)] = "SFIXED32";
  S[(S.SFIXED64 = 16)] = "SFIXED64"; S[(S.SINT32 = 17)] = "SINT32"; S[(S.SINT64 = 18)] = "SINT64";
})(ScalarType || (ScalarType = {}));

var LongType;
(function (L) { L[(L.BIGINT = 0)] = "BIGINT"; L[(L.STRING = 1)] = "STRING"; L[(L.NUMBER = 2)] = "NUMBER"; })(LongType || (LongType = {}));

var RepeatType;
(function (R) { R[(R.NO = 0)] = "NO"; R[(R.PACKED = 1)] = "PACKED"; R[(R.UNPACKED = 2)] = "UNPACKED"; })(RepeatType || (RepeatType = {}));

/* --------------------------- MESSAGE RUNTIME --------------------------- */
const MESSAGE_TYPE_SYMBOL = Symbol.for("protobuf-ts/message-type");

function camelCase(name) {
  let upper = false;
  const out = [];
  for (let i = 0; i < name.length; i++) {
    const c = name.charAt(i);
    if (c === "_") upper = true;
    else if (/\d/.test(c)) { out.push(c); upper = true; }
    else if (upper) { out.push(c.toUpperCase()); upper = false; }
    else if (i === 0) out.push(c.toLowerCase());
    else out.push(c);
  }
  return out.join("");
}

function normalizeField(f) {
  return {
    ...f,
    localName: f.localName ?? camelCase(f.name),
    jsonName: f.jsonName ?? camelCase(f.name),
    repeat: f.repeat ?? RepeatType.NO,
    opt: f.opt ?? (f.repeat || f.oneof ? false : f.kind === "message"),
  };
}

class MessageType {
  constructor(typeName, fields, options) {
    this.defaultCheckDepth = 16;
    this.typeName = typeName;
    this.fields = fields.map(normalizeField);
    this.options = options ?? {};
    this.messagePrototype = Object.create(null);
    Object.defineProperty(this.messagePrototype, MESSAGE_TYPE_SYMBOL, { value: this });
  }
  create(value) {
    const msg = Object.create(this.messagePrototype);
    for (const f of this.fields) {
      const name = f.localName;
      if (!f.opt) {
        if (f.oneof) msg[f.oneof] = { oneofKind: undefined };
        else if (f.repeat) msg[name] = [];
        else switch (f.kind) {
          case "scalar": msg[name] = defaultScalar(f.T, f.L); break;
          case "enum": msg[name] = 0; break;
          case "map": msg[name] = {}; break;
        }
      }
    }
    if (value !== undefined) this.mergePartial(msg, value);
    return msg;
  }
  clone(msg) { const out = this.create(); this.mergePartial(out, msg); return out; }
  mergePartial(target, source) {
    for (const f of this.fields) {
      const name = f.localName;
      let value, outRef;
      if (f.oneof) {
        const o = source[f.oneof];
        if (!o || o.oneofKind == null) continue;
        value = o[name];
        outRef = target[f.oneof];
        outRef.oneofKind = o.oneofKind;
        if (value == null) { delete outRef[name]; continue; }
      } else {
        value = source[name];
        outRef = target;
        if (value == null) continue;
      }
      if (f.repeat) outRef[name].length = value.length;
      switch (f.kind) {
        case "scalar": case "enum":
          if (f.repeat) for (let i = 0; i < value.length; i++) outRef[name][i] = value[i];
          else outRef[name] = value;
          break;
        case "message": {
          const M = f.T();
          if (f.repeat) for (let i = 0; i < value.length; i++) outRef[name][i] = M.create(value[i]);
          else if (outRef[name] === undefined) outRef[name] = M.create(value);
          else M.mergePartial(outRef[name], value);
          break;
        }
        case "map":
          if (f.V.kind === "message") {
            const M = f.V.T();
            for (const k of Object.keys(value)) outRef[name][k] = M.create(value[k]);
          } else Object.assign(outRef[name], value);
          break;
      }
    }
  }
  fromBinary(bytes, opts) {
    const o = normalizeReadOptions(opts);
    return this.internalBinaryRead(o.readerFactory(bytes), bytes.byteLength, o);
  }
  toBinary(msg, opts) {
    const o = normalizeWriteOptions(opts);
    const w = o.writerFactory();
    this.internalBinaryWrite(msg, w, o);
    return w.finish();
  }
  internalBinaryRead(reader, length, opts, target) {
    const msg = target ?? this.create();
    const end = reader.pos + length;
    while (reader.pos < end) {
      const [no, wt] = reader.tag();
      const field = this.fields.find((f) => f.no === no);
      if (!field) {
        const read = opts.readUnknownField;
        if (read === "throw") throw new Error(`Trường không xác định ${no} (kiểu dây ${wt}) cho ${this.typeName}`);
        const data = reader.skip(wt);
        if (read !== false) (read === true ? UnknownFieldHandler.onRead : read)(this.typeName, msg, no, wt, data);
        continue;
      }
      this.readField(reader, field, msg, wt, opts);
    }
    return msg;
  }
  readField(reader, field, msg, wt, opts) {
    let target = msg;
    const repeat = field.repeat;
    const name = field.localName;
    if (field.oneof) {
      target = msg[field.oneof];
      if (target.oneofKind !== name) target = msg[field.oneof] = { oneofKind: name };
    }
    switch (field.kind) {
      case "scalar": case "enum": {
        const T = field.kind === "enum" ? ScalarType.INT32 : field.T;
        const L = field.kind === "scalar" ? field.L : undefined;
        if (repeat) {
          const arr = target[name];
          if (wt === WireType.LengthDelimited && T !== ScalarType.STRING && T !== ScalarType.BYTES) {
            const end = reader.uint32() + reader.pos;
            while (reader.pos < end) arr.push(this.readScalar(reader, T, L));
          } else arr.push(this.readScalar(reader, T, L));
        } else target[name] = this.readScalar(reader, T, L);
        break;
      }
      case "message": {
        if (repeat) target[name].push(field.T().internalBinaryRead(reader, reader.uint32(), opts));
        else target[name] = field.T().internalBinaryRead(reader, reader.uint32(), opts, target[name]);
        break;
      }
      case "map": {
        const [k, v] = this.readMapEntry(field, reader, opts);
        target[name][k] = v;
        break;
      }
    }
  }
  readScalar(reader, T, L) {
    switch (T) {
      case ScalarType.INT32: return reader.int32();
      case ScalarType.STRING: return reader.string();
      case ScalarType.BOOL: return reader.bool();
      case ScalarType.DOUBLE: return reader.double();
      case ScalarType.FLOAT: return reader.float();
      case ScalarType.INT64: return fromLong(reader.int64(), L);
      case ScalarType.UINT64: return fromLong(reader.uint64(), L);
      case ScalarType.FIXED64: return fromLong(reader.fixed64(), L);
      case ScalarType.FIXED32: return reader.fixed32();
      case ScalarType.BYTES: return reader.bytes();
      case ScalarType.UINT32: return reader.uint32();
      case ScalarType.SFIXED32: return reader.sfixed32();
      case ScalarType.SFIXED64: return fromLong(reader.sfixed64(), L);
      case ScalarType.SINT32: return reader.sint32();
      case ScalarType.SINT64: return fromLong(reader.sint64(), L);
    }
  }
  readMapEntry(field, reader, opts) {
    const len = reader.uint32();
    const end = reader.pos + len;
    let key, val;
    while (reader.pos < end) {
      const [no, wt] = reader.tag();
      switch (no) {
        case 1:
          key = field.K === ScalarType.BOOL ? reader.bool().toString() : this.readScalar(reader, field.K, LongType.STRING);
          break;
        case 2:
          switch (field.V.kind) {
            case "scalar": val = this.readScalar(reader, field.V.T, field.V.L); break;
            case "enum": val = reader.int32(); break;
            case "message": val = field.V.T().internalBinaryRead(reader, reader.uint32(), opts); break;
          }
          break;
        default: throw new Error(`Trường không xác định ${no} trong map ${this.typeName}#${field.name}`);
      }
    }
    if (key === undefined) {
      const d = defaultScalar(field.K);
      key = field.K === ScalarType.BOOL ? d.toString() : d;
    }
    if (val === undefined) {
      switch (field.V.kind) {
        case "scalar": val = defaultScalar(field.V.T, field.V.L); break;
        case "enum": val = 0; break;
        case "message": val = field.V.T().create(); break;
      }
    }
    return [key, val];
  }
  internalBinaryWrite(msg, writer, opts) {
    for (const f of this.fields) {
      let value, present;
      const repeat = f.repeat, name = f.localName;
      if (f.oneof) {
        const o = msg[f.oneof];
        if (o.oneofKind !== name) continue;
        value = o[name];
        present = true;
      } else {
        value = msg[name];
        present = false;
      }
      switch (f.kind) {
        case "scalar": case "enum": {
          const T = f.kind === "enum" ? ScalarType.INT32 : f.T;
          if (repeat) {
            if (repeat === RepeatType.PACKED) this.writePacked(writer, T, f.no, value);
            else for (const v of value) this.writeScalar(writer, T, f.no, v, true);
          } else if (value === undefined) assert(f.opt);
          else this.writeScalar(writer, T, f.no, value, present || f.opt);
          break;
        }
        case "message": {
          if (repeat) for (const v of value) this.writeMessage(writer, f.T(), f.no, v, opts);
          else this.writeMessage(writer, f.T(), f.no, value, opts);
          break;
        }
        case "map": {
          for (const [k, v] of Object.entries(value)) {
            writer.tag(f.no, WireType.LengthDelimited).fork();
            let key = k;
            if (f.K === ScalarType.INT32 || f.K === ScalarType.FIXED32 || f.K === ScalarType.UINT32 || f.K === ScalarType.SFIXED32 || f.K === ScalarType.SINT32) key = Number.parseInt(k);
            else if (f.K === ScalarType.BOOL) key = k === "true";
            this.writeScalar(writer, f.K, 1, key, true);
            if (f.V.kind === "message") this.writeMessage(writer, f.V.T(), 2, v, opts);
            else this.writeScalar(writer, f.V.kind === "enum" ? ScalarType.INT32 : f.V.T, 2, v, true);
            writer.join();
          }
          break;
        }
      }
    }
    const w = opts.writeUnknownFields;
    if (w !== false) (w === true ? UnknownFieldHandler.onWrite : w)(this.typeName, msg, writer);
    return writer;
  }
  writeMessage(writer, M, no, val, opts) {
    if (val === undefined) return;
    M.internalBinaryWrite(val, writer.tag(no, WireType.LengthDelimited).fork(), opts);
    writer.join();
  }
  writePacked(writer, T, no, vals) {
    if (!vals.length) return;
    assert(T !== ScalarType.BYTES && T !== ScalarType.STRING);
    writer.tag(no, WireType.LengthDelimited).fork();
    for (const v of vals) this.writeScalarValue(writer, T, v);
    writer.join();
  }
  writeScalar(writer, T, no, val, emitDefault) {
    const info = scalarInfo(T, val);
    if (!info[2] || emitDefault) {
      writer.tag(no, info[0]);
      this.writeScalarValue(writer, T, val);
    }
  }
  writeScalarValue(writer, T, val) {
    switch (T) {
      case ScalarType.INT32: writer.int32(val); break;
      case ScalarType.STRING: writer.string(val); break;
      case ScalarType.BOOL: writer.bool(val); break;
      case ScalarType.UINT32: writer.uint32(val); break;
      case ScalarType.DOUBLE: writer.double(val); break;
      case ScalarType.FLOAT: writer.float(val); break;
      case ScalarType.INT64: writer.int64(val); break;
      case ScalarType.UINT64: writer.uint64(val); break;
      case ScalarType.FIXED64: writer.fixed64(val); break;
      case ScalarType.BYTES: writer.bytes(val); break;
      case ScalarType.FIXED32: writer.fixed32(val); break;
      case ScalarType.SFIXED32: writer.sfixed32(val); break;
      case ScalarType.SFIXED64: writer.sfixed64(val); break;
      case ScalarType.SINT32: writer.sint32(val); break;
      case ScalarType.SINT64: writer.sint64(val); break;
    }
  }
}

function scalarInfo(T, val) {
  let wt = WireType.Varint, fn, undef = val === undefined, zero = val === 0;
  switch (T) {
    case ScalarType.INT32: fn = "int32"; break;
    case ScalarType.STRING: zero = undef || !val.length; wt = WireType.LengthDelimited; fn = "string"; break;
    case ScalarType.BOOL: zero = val === false; fn = "bool"; break;
    case ScalarType.UINT32: fn = "uint32"; break;
    case ScalarType.DOUBLE: wt = WireType.Bit64; fn = "double"; break;
    case ScalarType.FLOAT: wt = WireType.Bit32; fn = "float"; break;
    case ScalarType.INT64: zero = undef || Int64.from(val).isZero(); fn = "int64"; break;
    case ScalarType.UINT64: zero = undef || Uint64.from(val).isZero(); fn = "uint64"; break;
    case ScalarType.FIXED64: zero = undef || Uint64.from(val).isZero(); wt = WireType.Bit64; fn = "fixed64"; break;
    case ScalarType.BYTES: zero = undef || !val.byteLength; wt = WireType.LengthDelimited; fn = "bytes"; break;
    case ScalarType.FIXED32: wt = WireType.Bit32; fn = "fixed32"; break;
    case ScalarType.SFIXED32: wt = WireType.Bit32; fn = "sfixed32"; break;
    case ScalarType.SFIXED64: zero = undef || Int64.from(val).isZero(); wt = WireType.Bit64; fn = "sfixed64"; break;
    case ScalarType.SINT32: fn = "sint32"; break;
    case ScalarType.SINT64: zero = undef || Int64.from(val).isZero(); fn = "sint64"; break;
  }
  return [wt, fn, undef || zero];
}

function defaultScalar(T, L) {
  switch (T) {
    case ScalarType.BOOL: return false;
    case ScalarType.UINT64: case ScalarType.FIXED64: return fromLong(Uint64.ZERO, L);
    case ScalarType.INT64: case ScalarType.SFIXED64: case ScalarType.SINT64: return fromLong(Int64.ZERO, L);
    case ScalarType.DOUBLE: case ScalarType.FLOAT: return 0;
    case ScalarType.BYTES: return new Uint8Array(0);
    case ScalarType.STRING: return "";
    default: return 0;
  }
}

function fromLong(long, L) {
  switch (L) {
    case LongType.BIGINT: return long.toBigInt();
    case LongType.NUMBER: return long.toNumber();
    default: return long.toString();
  }
}

/* ------------------------- MESSAGE YOUTUBE ------------------------- */
const Run = new MessageType("youtube.component.Run", [{ no: 1, name: "text", kind: "scalar", T: ScalarType.STRING }]);
const Label = new MessageType("youtube.component.Label", [{ no: 1, name: "runs", kind: "message", repeat: RepeatType.UNPACKED, T: () => Run }]);
const Param = new MessageType("youtube.component.Param", [
  { no: 1, name: "key", kind: "scalar", T: ScalarType.STRING },
  { no: 2, name: "value", kind: "scalar", T: ScalarType.STRING },
]);
const ServiceTrackingParam = new MessageType("youtube.component.ServiceTrackingParam", [
  { no: 1, name: "service", kind: "scalar", T: ScalarType.INT32 },
  { no: 2, name: "params", kind: "message", repeat: RepeatType.UNPACKED, T: () => Param },
]);
const ResponseContext = new MessageType("youtube.component.ResponseContext", [
  { no: 6, name: "serviceTrackingParams", kind: "message", repeat: RepeatType.UNPACKED, T: () => ServiceTrackingParam },
]);

const Browse = new MessageType("youtube.response.browse.Browse", [
  { no: 1, name: "responseContext", kind: "message", T: () => ResponseContext },
  { no: 9, name: "content", kind: "message", T: () => BrowseContent },
  { no: 10, name: "onResponseReceivedAction", kind: "message", T: () => BrowseContent },
]);
const BrowseContent = new MessageType("youtube.response.browse.Content", [
  { no: 58173949, name: "singleColumnResultsRenderer", kind: "message", T: () => SingleColumnResultsRenderer },
  { no: 153515154, name: "elementRenderer", kind: "message", T: () => ElementRenderer },
  { no: 49399797, name: "sectionListRenderer", kind: "message", T: () => SectionListRenderer },
]);
const SingleColumnResultsRenderer = new MessageType("youtube.response.browse.SingleColumnResultsRenderer", [
  { no: 1, name: "tabs", kind: "message", repeat: RepeatType.UNPACKED, T: () => BrowseTabSupportedRenderer },
]);
const BrowseTabSupportedRenderer = new MessageType("youtube.response.browse.BrowseTabSupportedRenderer", [
  { no: 58174010, name: "tabRenderer", kind: "message", T: () => TabRenderer },
]);
const TabRenderer = new MessageType("youtube.response.browse.TabRenderer", [{ no: 4, name: "content", kind: "message", T: () => BrowseContent }]);
const SectionListRenderer = new MessageType("youtube.response.browse.SectionListRenderer", [
  { no: 1, name: "sectionListSupportedRenderers", kind: "message", repeat: RepeatType.UNPACKED, T: () => SectionListSupportedRenderer },
]);
const SectionListSupportedRenderer = new MessageType("youtube.response.browse.SectionListSupportedRenderer", [
  { no: 50195462, name: "itemSectionRenderer", kind: "message", T: () => ItemSectionRenderer },
  { no: 51845067, name: "shelfRenderer", kind: "message", T: () => ShelfRenderer },
  { no: 221496734, name: "musicDescriptionShelfRenderer", kind: "message", T: () => MusicDescriptionShelfRenderer },
]);
const ItemSectionRenderer = new MessageType("youtube.response.browse.ItemSectionRenderer", [
  { no: 1, name: "richItemContents", kind: "message", repeat: RepeatType.UNPACKED, T: () => RichItemContent },
]);
const RichItemContent = new MessageType("youtube.response.browse.RichItemContent", [
  { no: 153515154, name: "videoWithContextRenderer", kind: "message", T: () => ElementRenderer },
]);
const ElementRenderer = new MessageType("youtube.response.browse.ElementRenderer", [
  { no: 172660663, name: "videoRendererContent", kind: "message", T: () => VideoRendererContent },
]);
const VideoRendererContent = new MessageType("youtube.response.browse.VideoRendererContent", [
  { no: 1, name: "videoInfo", kind: "message", T: () => VideoInfo },
  { no: 2, name: "renderInfo", kind: "message", T: () => RenderInfo },
]);
const VideoInfo = new MessageType("youtube.response.browse.VideoInfo", [
  { no: 168777401, name: "videoContext", kind: "message", T: () => VideoContext },
]);
const VideoContext = new MessageType("youtube.response.browse.VideoContext", [
  { no: 5, name: "videoContent", kind: "message", T: () => VideoContent },
]);
const VideoContent = new MessageType("youtube.response.browse.VideoContent", [
  { no: 465160965, name: "timedLyricsRender", kind: "message", T: () => TimedLyricsRender },
]);
const TimedLyricsRender = new MessageType("youtube.response.browse.TimedLyricsRender", [
  { no: 4, name: "timedLyricsContent", kind: "message", T: () => TimedLyricsContent },
]);
const TimedLyricsContent = new MessageType("youtube.response.browse.TimedLyricsContent", [
  { no: 1, name: "runs", kind: "message", repeat: RepeatType.UNPACKED, T: () => Run },
  { no: 2, name: "footerLabel", kind: "scalar", T: ScalarType.STRING },
]);
const RenderInfo = new MessageType("youtube.response.browse.RenderInfo", [
  { no: 183314536, name: "layoutRender", kind: "message", T: () => LayoutRender },
]);
const LayoutRender = new MessageType("youtube.response.browse.LayoutRender", [{ no: 1, name: "eml", kind: "scalar", T: ScalarType.STRING }]);
const ShelfRenderer = new MessageType("youtube.response.browse.ShelfRenderer", [
  { no: 5, name: "richSectionContent", kind: "message", T: () => RichSectionContent },
]);
const RichSectionContent = new MessageType("youtube.response.browse.RichSectionContent", [
  { no: 51431404, name: "reelShelfRenderer", kind: "message", T: () => ReelShelfRenderer },
]);
const ReelShelfRenderer = new MessageType("youtube.response.browse.ReelShelfRenderer", [
  { no: 1, name: "richItemContents", kind: "message", repeat: RepeatType.UNPACKED, T: () => RichItemContent },
]);
const MusicDescriptionShelfRenderer = new MessageType("youtube.response.browse.MusicDescriptionShelfRenderer", [
  { no: 3, name: "description", kind: "message", T: () => Label },
  { no: 10, name: "footer", kind: "message", T: () => Label },
]);

const Next = new MessageType("youtube.response.next.Next", [
  { no: 7, name: "content", kind: "message", T: () => NextContent },
  { no: 8, name: "onResponseReceivedAction", kind: "message", T: () => BrowseContent },
]);
const NextContent = new MessageType("youtube.response.next.Content", [{ no: 51779735, name: "nextResult", kind: "message", T: () => NextResult }]);
const NextResult = new MessageType("youtube.response.next.NextResult", [{ no: 1, name: "content", kind: "message", T: () => BrowseContent }]);

const Search = new MessageType("youtube.response.search.Search", [
  { no: 4, name: "content", kind: "message", T: () => BrowseContent },
  { no: 7, name: "onResponseReceivedCommand", kind: "message", T: () => OnResponseReceivedCommand },
]);
const OnResponseReceivedCommand = new MessageType("youtube.response.search.OnResponseReceivedCommand", [
  { no: 50195462, name: "itemSectionRenderer", kind: "message", T: () => ItemSectionRenderer },
  { no: 49399797, name: "appendContinuationItemsAction", kind: "message", T: () => SectionListRenderer },
]);

const Shorts = new MessageType("youtube.response.shorts.Shorts", [
  { no: 2, name: "entries", kind: "message", repeat: RepeatType.UNPACKED, T: () => ShortsEntry },
]);
const ShortsEntry = new MessageType("youtube.response.shorts.Entry", [{ no: 1, name: "command", kind: "message", T: () => ShortsCommand }]);
const ShortsCommand = new MessageType("youtube.response.shorts.Command", [
  { no: 139608561, name: "reelWatchEndpoint", kind: "message", T: () => ReelWatchEndpoint },
]);
const ReelWatchEndpoint = new MessageType("youtube.response.shorts.ReelWatchEndpoint", [{ no: 8, name: "overlay", kind: "message", T: () => Overlay }]);
const Overlay = new MessageType("youtube.response.shorts.Overlay", [
  { no: 139970731, name: "reelPlayerOverlayRenderer", kind: "message", T: () => ReelPlayerOverlayRenderer },
]);
const ReelPlayerOverlayRenderer = new MessageType("youtube.response.shorts.ReelPlayerOverlayRenderer", [
  { no: 12, name: "style", kind: "scalar", T: ScalarType.INT32 },
]);

const Guide = new MessageType("youtube.response.guide.Guide", [
  { no: 4, name: "labelItems", kind: "message", repeat: RepeatType.UNPACKED, T: () => GuideItem },
  { no: 6, name: "iconItems", kind: "message", repeat: RepeatType.UNPACKED, T: () => GuideItem },
]);
const GuideItem = new MessageType("youtube.response.guide.Item", [
  { no: 117866661, name: "guideSectionRenderer", kind: "message", T: () => GuideSectionRenderer },
]);
const GuideSectionRenderer = new MessageType("youtube.response.guide.GuideSectionRenderer", [
  { no: 1, name: "rendererItems", kind: "message", repeat: RepeatType.UNPACKED, T: () => GuideRendererItem },
]);
const GuideRendererItem = new MessageType("youtube.response.guide.RendererItem", [
  { no: 318370163, name: "iconRender", kind: "message", T: () => GuideEntryRenderer },
  { no: 117501096, name: "labelRender", kind: "message", T: () => GuideEntryRenderer },
]);
const GuideEntryRenderer = new MessageType("youtube.response.guide.guideEntryRenderer", [
  { no: 1, name: "browseId", kind: "scalar", T: ScalarType.STRING },
]);

const Player = new MessageType("youtube.response.player.Player", [
  { no: 7, name: "adPlacements", kind: "message", repeat: RepeatType.UNPACKED, T: () => AdPlacement },
  { no: 2, name: "playabilityStatus", kind: "message", T: () => PlayabilityStatus },
  { no: 9, name: "playbackTracking", kind: "message", T: () => PlaybackTracking },
  { no: 10, name: "captions", kind: "message", T: () => Captions },
  { no: 68, name: "adSlots", kind: "message", repeat: RepeatType.UNPACKED, T: () => AdSlot },
]);
const AdPlacement = new MessageType("youtube.response.player.AdPlacement", [
  { no: 84813246, name: "adPlacementRenderer", kind: "message", T: () => AdPlacementRenderer },
]);
const AdPlacementRenderer = new MessageType("youtube.response.player.AdPlacementRenderer", [
  { no: 4, name: "params", kind: "scalar", T: ScalarType.STRING },
]);
const PlayabilityStatus = new MessageType("youtube.response.player.PlayabilityStatus", [
  { no: 21, name: "pictureInPictureRender", kind: "message", T: () => PictureInPictureRenderer },
  { no: 11, name: "backgroundPlayerRender", kind: "message", T: () => BackgroundRenderer },
]);
const PictureInPictureRenderer = new MessageType("youtube.response.player.PictureInPictureSupportedRenderer", [
  { no: 151635310, name: "pictureInPictureAbility", kind: "message", T: () => PictureInPictureAbility },
]);
const PictureInPictureAbility = new MessageType("youtube.response.player.PictureInPictureAbility", [
  { no: 1, name: "active", kind: "scalar", T: ScalarType.BOOL },
  { no: 4, name: "f4", kind: "scalar", T: ScalarType.INT32 },
  { no: 6, name: "f6", kind: "scalar", T: ScalarType.INT32 },
  { no: 8, name: "f8", kind: "scalar", T: ScalarType.INT32 },
]);
const BackgroundRenderer = new MessageType("youtube.response.player.BackgroundSupportedRenderer", [
  { no: 64657230, name: "backgroundAbility", kind: "message", T: () => BackgroundAbility },
]);
const BackgroundAbility = new MessageType("youtube.response.player.BackgroundAbility", [
  { no: 1, name: "active", kind: "scalar", T: ScalarType.BOOL },
]);
const Tracking = new MessageType("youtube.response.player.Tracking", [{ no: 1, name: "baseUrl", kind: "scalar", T: ScalarType.STRING }]);
const PlaybackTracking = new MessageType("youtube.response.player.PlaybackTracking", [
  { no: 1, name: "videostatsPlaybackUrl", kind: "message", T: () => Tracking },
  { no: 2, name: "videostatsDelayplayUrl", kind: "message", T: () => Tracking },
  { no: 3, name: "videostatsWatchtimeUrl", kind: "message", T: () => Tracking },
  { no: 4, name: "ptrackingUrl", kind: "message", T: () => Tracking },
  { no: 5, name: "qoeUrl", kind: "message", T: () => Tracking },
  { no: 13, name: "atrUrl", kind: "message", T: () => Tracking },
  { no: 15, name: "videostatsEngageUrl", kind: "message", T: () => Tracking },
  { no: 18, name: "pageadViewthroughconversion", kind: "message", T: () => Tracking },
]);
const Captions = new MessageType("youtube.response.player.Captions", [
  { no: 51621377, name: "playerCaptionsTrackListRenderer", jsonName: "playerCaptionsTracklistRenderer", kind: "message", T: () => PlayerCaptionsTrackListRenderer },
]);
const PlayerCaptionsTrackListRenderer = new MessageType("youtube.response.player.PlayerCaptionsTrackListRenderer", [
  { no: 1, name: "captionTracks", kind: "message", repeat: RepeatType.UNPACKED, T: () => CaptionTrack },
  { no: 2, name: "audioTracks", kind: "message", repeat: RepeatType.UNPACKED, T: () => AudioTrack },
  { no: 3, name: "translationLanguages", kind: "message", repeat: RepeatType.UNPACKED, T: () => TranslationLanguage },
  { no: 4, name: "defaultAudioTrackIndex", kind: "scalar", opt: true, T: ScalarType.INT32 },
  { no: 6, name: "defaultCaptionTrackIndex", kind: "scalar", opt: true, T: ScalarType.INT32 },
]);
const CaptionTrack = new MessageType("youtube.response.player.CaptionTrack", [
  { no: 1, name: "baseUrl", kind: "scalar", T: ScalarType.STRING },
  { no: 2, name: "name", kind: "message", T: () => Label },
  { no: 3, name: "vssId", kind: "scalar", T: ScalarType.STRING },
  { no: 4, name: "languageCode", kind: "scalar", T: ScalarType.STRING },
  { no: 5, name: "kind", kind: "scalar", opt: true, T: ScalarType.STRING },
  { no: 6, name: "rtl", kind: "scalar", opt: true, T: ScalarType.BOOL },
  { no: 7, name: "isTranslatable", kind: "scalar", T: ScalarType.BOOL },
]);
const AudioTrack = new MessageType("youtube.response.player.AudioTrack", [
  { no: 2, name: "captionTrackIndices", kind: "scalar", repeat: RepeatType.PACKED, T: ScalarType.INT32 },
  { no: 3, name: "defaultCaptionTrackIndex", kind: "scalar", opt: true, T: ScalarType.INT32 },
  { no: 4, name: "forcedCaptionTrackIndex", kind: "scalar", opt: true, T: ScalarType.INT32 },
  { no: 5, name: "visibility", kind: "scalar", opt: true, T: ScalarType.INT32 },
  { no: 6, name: "hasDefaultTrack", kind: "scalar", opt: true, T: ScalarType.BOOL },
  { no: 7, name: "hasForcedTrack", kind: "scalar", opt: true, T: ScalarType.BOOL },
  { no: 8, name: "audioTrackId", kind: "scalar", opt: true, T: ScalarType.STRING },
  { no: 11, name: "captionsInitialState", kind: "scalar", opt: true, T: ScalarType.INT32 },
]);
const TranslationLanguage = new MessageType("youtube.response.player.TranslationLanguage", [
  { no: 1, name: "languageCode", kind: "scalar", T: ScalarType.STRING },
  { no: 2, name: "languageName", kind: "message", T: () => Label },
]);
const AdSlot = new MessageType("youtube.response.player.AdSlot", [
  { no: 424701016, name: "render", kind: "message", T: () => AdSlotRender },
]);
const AdSlotRender = new MessageType("youtube.response.player.AdSlot.Render", []);

const Setting = new MessageType("youtube.response.setting.Setting", [
  { no: 6, name: "settingItems", kind: "message", repeat: RepeatType.UNPACKED, T: () => SettingItem },
  { no: 7, name: "collectionItems", kind: "message", repeat: RepeatType.UNPACKED, T: () => SettingItem },
]);
const SettingItem = new MessageType("youtube.response.setting.SettingItem", [
  { no: 88478200, name: "backgroundPlayBackSettingRenderer", kind: "message", T: () => BackgroundPlayBackSettingRenderer },
  { no: 66930374, name: "settingCategoryCollectionRenderer", kind: "message", T: () => SettingCategoryCollectionRenderer },
]);
const Icon = new MessageType("youtube.response.setting.Icon", [{ no: 1, name: "iconType", kind: "scalar", T: ScalarType.INT32 }]);
const BackgroundPlayBackSettingRenderer = new MessageType("youtube.response.setting.BackgroundPlayBackSettingRenderer", [
  { no: 1, name: "name", kind: "message", T: () => Label },
  { no: 2, name: "backgroundPlayback", kind: "scalar", T: ScalarType.BOOL },
  { no: 3, name: "download", kind: "scalar", T: ScalarType.BOOL },
  { no: 5, name: "trackingParams", kind: "scalar", T: ScalarType.BYTES },
  { no: 9, name: "downloadQualitySelection", kind: "scalar", T: ScalarType.BOOL },
  { no: 10, name: "smartDownload", kind: "scalar", T: ScalarType.BOOL },
  { no: 14, name: "icon", kind: "message", T: () => Icon },
]);
const SettingCategoryCollectionRenderer = new MessageType("youtube.response.setting.SettingCategoryCollectionRenderer", [
  { no: 2, name: "name", kind: "message", T: () => Label },
  { no: 3, name: "subSettings", kind: "message", repeat: RepeatType.UNPACKED, T: () => SubSetting },
  { no: 4, name: "categoryId", kind: "scalar", T: ScalarType.INT32 },
  { no: 5, name: "icon", kind: "message", T: () => Icon },
]);
const SubSetting = new MessageType("youtube.response.setting.SubSetting", [
  { no: 61331416, name: "settingBooleanRenderer", kind: "message", T: () => SettingBooleanRenderer },
]);
const SettingBooleanRenderer = new MessageType("youtube.response.setting.SettingBooleanRenderer", [
  { no: 2, name: "title", kind: "message", T: () => Label },
  { no: 3, name: "description", kind: "message", T: () => Label },
  { no: 5, name: "enableServiceEndpoint", kind: "message", T: () => ServiceEndpoint },
  { no: 6, name: "disableServiceEndpoint", kind: "message", T: () => ServiceEndpoint },
  { no: 15, name: "itemId", kind: "scalar", T: ScalarType.INT32 },
]);
const ServiceEndpoint = new MessageType("youtube.response.setting.ServiceEndpoint", [
  { no: 81212182, name: "setClientSettingEndpoint", kind: "message", T: () => SetClientSettingEndpoint },
]);
const SetClientSettingEndpoint = new MessageType("youtube.response.setting.SetClientSettingEndpoint", [
  { no: 1, name: "settingData", kind: "message", T: () => SettingData },
]);
const SettingData = new MessageType("youtube.response.setting.SettingData", [
  { no: 1, name: "clientSettingEnum", kind: "message", T: () => ClientSettingEnum },
  { no: 3, name: "boolValue", kind: "scalar", T: ScalarType.BOOL },
]);
const ClientSettingEnum = new MessageType("youtube.response.setting.ClientSettingEnum", [
  { no: 1, name: "item", kind: "scalar", T: ScalarType.INT32 },
]);

const Watch = new MessageType("youtube.response.watch.Watch", [
  { no: 1, name: "contents", kind: "message", repeat: RepeatType.UNPACKED, T: () => WatchContent },
]);
const WatchContent = new MessageType("youtube.response.watch.Content", [
  { no: 2, name: "player", kind: "message", T: () => Player },
  { no: 3, name: "next", kind: "message", T: () => Next },
]);

/* --------------------------- ENVIRONMENT --------------------------- */
class Environment {
  constructor(name, type, options) {
    this.name = name ?? "";
    this.isDebug = options?.debug ?? false;
    if (name) this.debug(`${name} Start`);
    this.className = type ?? "";
    this._times = new Map();
    this.request = {};
    this.response = {};
    this.init();
  }

  /* FIX: truyền đúng (name, clientKey, options) */
  static getInstance(name, type, options) {
    let key = "Surge";
    if (typeof $loon !== "undefined") key = "Loon";
    else if (typeof $task !== "undefined") key = "QuanX";
    if (!Environment.instances[key]) Environment.instances[key] = Environment.classNames[key](name, key, options);
    return Environment.instances[key];
  }

  createProxy(target) {
    return new Proxy(target, { get: this.getFn.bind(this), set: this.setFn.bind(this) });
  }
  getFn(target, prop) { return target[prop]; }
  setFn(target, prop, value) { target[prop] = value; return true; }

  init() {
    try { if (typeof $request !== "undefined" && $request) this.request = this.createProxy($request); }
    catch (e) { this.debug(e.toString()); }
    try { if (typeof $response !== "undefined" && $response) this.response = this.createProxy($response); }
    catch (e) { this.debug(e.toString()); }
  }

  get url() { return this.request.url ?? ""; }
  get bodyBytes() { return this.response.bodyBytes; }

  getJSON(key, def = {}) {
    const val = this.getVal(key);
    if (!val) return def;
    try { return JSON.parse(val); } catch (_) { return def; }
  }
  setJSON(value, key) { this.setVal(JSON.stringify(value), key); }
  msg() {}
  debug(m) {
    if (!this.isDebug) return;
    if (typeof m === "object") m = JSON.stringify(m);
    console.log(m);
  }
  log(m) {
    if (typeof m === "object") m = JSON.stringify(m);
    console.log(m);
  }
  timeStart(l) { this._times.set(l, Date.now()); }
  timeEnd(l) {
    if (!this._times.has(l)) return this.debug(`Timer ${l} không tồn tại.`);
    this.debug(`${l}: ${Date.now() - (this._times.get(l) ?? 0)}ms`);
    this._times.delete(l);
  }
  exit() { $done({}); }
  reject() { $done(); }
  decodeParams(e) { return e; }
}
Environment.instances = {};
Environment.classNames = {
  QuanX: (n, t, o) => new QuanXEnv(n, t, o),
  Surge: (n, t, o) => new SurgeEnv(n, t, o),
  Loon: (n, t, o) => new LoonEnv(n, t, o),
};

class SurgeEnv extends Environment {
  static clientAdapter = { bodyBytes: "body" };
  getFn(t, p) { return super.getFn(t, SurgeEnv.clientAdapter[p] || p); }
  setFn(t, p, v) { return super.setFn(t, SurgeEnv.clientAdapter[p] || p, v); }
  getVal(k) { return $persistentStore.read(k); }
  setVal(v, k) { $persistentStore.write(v, k); }
  msg(title = this.name, sub = "", body = "", url) {
    $notification.post(title, sub, body, url ? { action: { "open-url": url } } : {});
  }
  async fetch(req) {
    return new Promise((resolve, reject) => {
      const { method, body, bodyBytes, ...rest } = req;
      const payload = bodyBytes ?? body;
      const isBinary = payload instanceof Uint8Array;
      $httpClient[method.toLowerCase()]({ ...rest, body: payload, "binary-mode": isBinary }, (err, resp, data) => {
        if (err) return reject(err);
        const key = isBinary ? "bodyBytes" : "body";
        resolve({ status: resp.status ?? resp.statusCode, headers: resp.headers, [key]: data });
      });
    });
  }
  done(res) {
    const r = res.response ?? res;
    if (r.bodyBytes) { r.body = r.bodyBytes; delete r.bodyBytes; }
    $done(r);
  }
  decodeParams(e) {
    if (typeof $argument === "string" && !$argument.includes("{{{")) {
      try { Object.assign(e, JSON.parse($argument)); } catch (_) {}
    }
    return e;
  }
}

class QuanXEnv extends Environment {
  static clientAdapter = { id: "sessionIndex", status: "statusCode" };
  static transferBodyBytes(val, target) {
    if (val instanceof ArrayBuffer) return target === "Uint8Array" ? new Uint8Array(val) : val;
    if (val instanceof Uint8Array && target === "ArrayBuffer")
      return val.buffer.slice(val.byteOffset, val.byteLength + val.byteOffset);
    return val;
  }
  getFn(t, p) {
    const v = super.getFn(t, QuanXEnv.clientAdapter[p] || p);
    return p === "bodyBytes" ? QuanXEnv.transferBodyBytes(v, "Uint8Array") : v;
  }
  setFn(t, p, v) {
    const val = p === "bodyBytes" ? QuanXEnv.transferBodyBytes(v, "Uint8Array") : v;
    return super.setFn(t, QuanXEnv.clientAdapter[p] || p, val);
  }
  getVal(k) { return $prefs.valueForKey(k); }
  setVal(v, k) { $prefs.setValueForKey(v, k); }
  msg(title = this.name, sub = "", body = "", url) { $notify(title, sub, body, { "open-url": url ?? "" }); }
  async fetch(req) {
    return new Promise((resolve) => {
      const opts = { url: "", method: "GET" };
      for (const [k, v] of Object.entries(req)) {
        if (k === "id") opts.sessionIndex = v;
        else if (k === "bodyBytes") opts.bodyBytes = QuanXEnv.transferBodyBytes(v, "ArrayBuffer");
        else opts[k] = v;
      }
      if (req.bodyBytes) delete opts.body;
      $task.fetch(opts).then((res) => {
        const out = { status: 200, headers: {} };
        for (const [k, v] of Object.entries(res)) {
          if (k === "sessionIndex") out.id = v;
          else if (k === "bodyBytes") out.bodyBytes = QuanXEnv.transferBodyBytes(v, "Uint8Array");
          else if (k === "statusCode") out.status = v;
          else out[k] = v;
        }
        resolve(out);
      });
    });
  }
  done(res) {
    const r = res.response ?? res, out = {};
    for (const [k, v] of Object.entries(r)) {
      if (k === "status") out.status = `HTTP/1.1 ${v}`;
      else if (k === "bodyBytes") out.bodyBytes = QuanXEnv.transferBodyBytes(v, "ArrayBuffer");
      else out[k] = v;
    }
    $done(out);
  }
}

class LoonEnv extends SurgeEnv {
  decodeParams(e) {
    if (typeof $argument !== "undefined") {
      for (const k of Object.keys(e)) if ($argument?.[k] !== undefined) e[k] = $argument[k];
    }
    return e;
  }
}

const env = Environment.getInstance("YouTube", undefined, { debug: false });

/* --------------------------- TRANSLATE TOKEN --------------------------- */
function shuffleToken(h, ops) {
  const plus = "+", letterA = "a";
  for (let i = 0; i < ops.length - 2; i += 3) {
    const op2 = ops.charAt(i + 2);
    const n = op2 >= letterA ? op2.charCodeAt(0) - 87 : Number(op2);
    h = ops.charAt(i + 1) === plus ? (h >>> n) : h << n;
    h = ops.charAt(i) === plus ? (h + n) & 4294967295 : h ^ n;
  }
  return h;
}

function googleTranslateToken(text) {
  const ops1 = "+-a^+6", ops2 = "+-3^+b+-f";
  const codes = [];
  let a = 0;
  for (let i = 0; i < text.length; i++) {
    let c = text.charCodeAt(i);
    if (c < 128) codes[a++] = c;
    else if (c < 2048) { codes[a++] = (c >> 6) | 192; codes[a++] = (c & 63) | 128; }
    else {
      if ((c & 64512) === 55296 && i + 1 < text.length && (text.charCodeAt(i + 1) & 64512) === 56320) {
        c = 65536 + ((c & 1023) << 10) + (text.charCodeAt(++i) & 1023);
        codes[a++] = (c >> 18) | 240;
        codes[a++] = ((c >> 12) & 63) | 128;
      } else codes[a++] = (c >> 12) | 224;
      codes[a++] = ((c >> 6) & 63) | 128;
      codes[a++] = (c & 63) | 128;
    }
  }
  let h = 406644;
  for (let i = 0; i < codes.length; i++) { h += codes[i]; h = shuffleToken(h, ops1); }
  h = shuffleToken(h, ops2);
  h ^= 3293161072;
  if (h < 0) h = (h & 2147483647) + 2147483648;
  h %= 1e6;
  return h.toString() + "." + (h ^ 406644);
}

function googleTranslateUrl(text, lang) {
  return (
    "https://translate.google.com/translate_a/single" +
    `?client=gtx&sl=auto&tl=${lang}&hl=zh-CN` +
    "&dt=at&dt=bd&dt=ex&dt=ld&dt=md&dt=qca&dt=rw&dt=rm&dt=ss&dt=t" +
    `&source=bh&ssel=0&tsel=0&kc=1&tk=${googleTranslateToken(text)}` +
    `&q=${encodeURIComponent(text)}`
  );
}

/* FIX: cắt theo dòng, không cắt giữa câu */
function splitForTranslate(text, limit = 3800) {
  if (text.length <= limit) return [text];
  const parts = [];
  let buf = "";
  for (const line of text.split("\n")) {
    if ((buf ? buf.length + 1 : 0) + line.length > limit) {
      if (buf) { parts.push(buf); buf = ""; }
    }
    while (line.length > limit) {
      parts.push(line.slice(0, limit));
      buf = line.slice(limit);
      if (!buf) break;
    }
    if (buf.length + line.length > limit) { parts.push(buf); buf = ""; }
    else buf = buf ? buf + "\n" + line : line;
  }
  if (buf) parts.push(buf);
  return parts;
}

/* ------------------------------ BASE CLASS ------------------------------ */
class YouTubeAdvertiseInfo {
  constructor(msgType, name) {
    this.version = "1.2"; /* FIX: bump để reset cache trắng/đen đã nhiễm */
    this.whiteNo = [];
    this.blackNo = [];
    this.whiteEml = [];
    this.blackEml = [
      "inline_injection_entrypoint_layout.eml",
      "ad_slot_renderer.eml",
      "promoted_sparkles.eml",
      "search_promoted_sparkles_text.eml",
      "promoted_video.eml",
      "compact_promoted_video.eml",
      "brand_video_shelf.eml",
      "video_masthead_ad_v3.eml",
      "display_ad_renderer.eml",
      "ad_slot_and_layout_metadata.eml",
    ];
    this.needProcess = false;
    this.needSave = false;
    this.msgType = msgType;
    this.name = name;
    this.argument = this.decodeArgument();
    env.isDebug = Boolean(this.argument.debug);
    env.debug(this.name);

    const stored = env.getJSON("YouTubeAdvertiseInfo");
    env.debug(`currentVersion: ${this.version} / storedVersion: ${stored.version}`);
    if (stored && stored.version === this.version) {
      this.whiteNo = stored.whiteNo ?? [];
      this.blackNo = stored.blackNo ?? [];
      this.whiteEml = stored.whiteEml ?? [];
      this.blackEml = stored.blackEml ?? this.blackEml;
    }
  }

  decodeArgument() {
    return env.decodeParams({
      lyricLang: "off",
      captionLang: "off",
      blockUpload: true,
      blockImmersive: true,
      blockShorts: false,
      debug: false,
    });
  }

  fromBinary(bytes) {
    if (!(bytes instanceof Uint8Array) || !bytes.length) {
      env.log("YouTube: không lấy được binaryBody");
      return null;
    }
    try {
      this.message = this.msgType.fromBinary(bytes);
    } catch (e) {
      env.log("parse lỗi: " + e);
      return null;
    }
    env.debug(`bodyBytesSize: ${Math.floor(bytes.length / 1024)} kb`);
    return this;
  }

  toBinary() { return this.msgType.toBinary(this.message); }

  save() {
    if (!this.needSave) return;
    env.debug("Update Config");
    env.setJSON({
      version: this.version,
      whiteNo: this.whiteNo,
      blackNo: this.blackNo,
      whiteEml: this.whiteEml,
      blackEml: this.blackEml,
    }, "YouTubeAdvertiseInfo");
  }

  done() {
    this.save();
    if (!this.needProcess || !this.message) { env.debug("exit"); return env.exit(); }
    env.timeStart("toBinary");
    const bytes = this.toBinary();
    env.timeEnd("toBinary");
    env.debug(`modifiedBodySize: ${Math.floor(bytes.length / 1024)} kb`);
    env.done({ bodyBytes: bytes });
  }

  iterate(obj = {}, key, cb) {
    const stack = obj && typeof obj === "object" ? [obj] : [];
    while (stack.length) {
      const node = stack.pop();
      if (!node) continue;
      for (const k of Object.keys(node)) {
        if (k === key && cb(node)) return;
        const v = node[k];
        if (v && typeof v === "object") stack.push(v);
      }
    }
  }

  /* Dùng chung cho Player và Watch */
  cleanPlayer(player) {
    if (!player) return;
    if (Array.isArray(player.adPlacements)) { player.adPlacements = []; this.needProcess = true; }
    if (Array.isArray(player.adSlots)) { player.adSlots = []; this.needProcess = true; }

    const ps = player.playabilityStatus;
    if (ps) {
      ps.pictureInPictureRender = ps.pictureInPictureRender || {};
      const pip = (ps.pictureInPictureRender.pictureInPictureAbility =
        ps.pictureInPictureRender.pictureInPictureAbility || {});
      /* FIX: đủ cờ, không chỉ 'active' */
      pip.active = true;
      if (!pip.f4) pip.f4 = 1;
      if (!pip.f6) pip.f6 = 1;
      if (!pip.f8) pip.f8 = 1;

      ps.backgroundPlayerRender = ps.backgroundPlayerRender || {};
      ps.backgroundPlayerRender.backgroundAbility = ps.backgroundPlayerRender.backgroundAbility || {};
      ps.backgroundPlayerRender.backgroundAbility.active = true;

      this.needProcess = true;
    }

    /* FIX: captionLang giờ thực sự được dùng */
    this.translateCaptions(player);
  }

  translateCaptions(player) {
    const lang = (this.argument.captionLang ?? "").trim();
    if (!lang || lang === "off") return;
    const tracks = player?.captions?.playerCaptionsTrackListRenderer?.captionTracks;
    if (!Array.isArray(tracks)) return;
    for (const t of tracks) {
      if (typeof t.baseUrl !== "string" || !t.baseUrl) continue;
      if (/[?&]tlang=/.test(t.baseUrl)) continue;
      t.baseUrl += (t.baseUrl.includes("?") ? "&" : "?") + "tlang=" + encodeURIComponent(lang);
      this.needProcess = true;
    }
  }

  pure() { return this; }
}

/* -------------------------------- BROWSE -------------------------------- */
class BrowseInfo extends YouTubeAdvertiseInfo {
  constructor(msgType = Browse, name = "Browse") { super(msgType, name); }

  pure() {
    this.iterate(this.message, "richItemContents", (node) => {
      const list = node.richItemContents;
      if (!Array.isArray(list)) return false;
      for (let i = list.length - 1; i >= 0; i--) {
        if (this.isAdvertise(list[i])) { list.splice(i, 1); this.needProcess = true; }
      }
      return false;
    });
    return this.translate();
  }

  isAdvertise(item) {
    const first = UnknownFieldHandler.list(item)[0];
    return first ? this.handleFieldNo(first) : this.handleFieldEml(item);
  }

  handleFieldNo(field) {
    if (this.whiteNo.includes(field.no)) return false;
    if (this.blackNo.includes(field.no)) return true;
    const isAd = this.checkBufferIsAd(field);
    (isAd ? this.blackNo : this.whiteNo).push(field.no);
    this.needSave = true;
    return isAd;
  }

  handleFieldEml(item) {
    let isAd = false;
    this.iterate(item, "renderInfo", (node) => {
      const eml = node.renderInfo?.layoutRender?.eml?.split("|")?.[0] ?? "";
      if (this.whiteEml.includes(eml)) isAd = false;
      else if (this.blackEml.includes(eml) || /shorts(?!_pivot_item)/.test(eml)) isAd = true;
      else {
        const content = node?.videoInfo?.videoContext?.videoContent;
        if (content) {
          isAd = this.checkUnknownFiled(content);
          (isAd ? this.blackEml : this.whiteEml).push(eml);
          this.needSave = true;
        }
      }
      return true;
    });
    return isAd;
  }

  checkBufferIsAd(field) {
    if (!field || !field.data || field.data.length < 1000) return false;
    const data = field.data;
    const needle = [112, 97, 103, 101, 97, 100]; // "pagead"
    const m = needle.length, n = data.length;
    if (n < m) return false;

    const last = new Int32Array(256).fill(-1);
    for (let i = 0; i < m; i++) last[needle[i]] = i;

    let i = 0;
    while (i <= n - m) {
      let j = m - 1;
      while (j >= 0 && data[i + j] === needle[j]) j--;
      if (j < 0) return true;
      const shift = m - 1 - last[data[i + m - 1]];
      i += shift > 0 ? shift : 1;
    }
    return false;
  }

  checkUnknownFiled(content) {
    if (!content) return false;
    return UnknownFieldHandler.list(content).some((f) => this.checkBufferIsAd(f));
  }

  getBrowseId() {
    let id = "";
    this.iterate(this.message?.responseContext, "key", (node) => {
      if (node.key === "browse_id") { id = node.value; return true; }
      return false;
    });
    return id;
  }

  async translate() {
    const lang = (this.argument.lyricLang ?? "").trim();
    if (lang === "off" || lang === "") return this;
    if (!(this.name === "Browse" && this.getBrowseId().startsWith("MPLYt"))) return this;

    let node = null, text = "";
    this.iterate(this.message, "timedLyricsContent", (n) => {
      const c = n.timedLyricsContent;
      if (!c || !Array.isArray(c.runs)) return false;
      node = c;
      text = c.runs.map((r) => r.text ?? "").join("\n");
      return true;
    });
    if (!node || !text) return this;

    try {
      const chunks = splitForTranslate(text);
      const out = [];
      for (const chunk of chunks) {
        const res = await env.fetch({ url: googleTranslateUrl(chunk, lang), method: "GET", headers: {} });
        if (!res || res.status !== 200 || typeof res.body !== "string") { env.debug("translate failed"); continue; }
        const parsed = JSON.parse(res.body);
        out.push((parsed[0] || [])
          .map((s) => (Array.isArray(s) && typeof s[0] === "string" ? s[0] : ""))
          .join(""));
      }
      const translated = out.join("\n").trim();
      if (!translated) return this;
      node.runs = [{ text: translated }];
      this.needProcess = true;
      env.debug("lyrics translated");
    } catch (e) {
      env.debug("translate error: " + e);
    }
    return this;
  }
}

/* FIX: feed đề xuất + kết quả tìm kiếm dùng chung logic chặn ads */
class FeedInfo extends BrowseInfo {
  constructor(msgType, name) { super(msgType, name); }
}

/* -------------------------------- PLAYER -------------------------------- */
class PlayerInfo extends YouTubeAdvertiseInfo {
  pure() { this.cleanPlayer(this.message); return this; }
}

/* --------------------------------- WATCH --------------------------------- */
class WatchInfo extends YouTubeAdvertiseInfo {
  pure() {
    for (const c of this.message.contents || []) if (c?.player) this.cleanPlayer(c.player);
    return this;
  }
}

/* --------------------------------- GUIDE --------------------------------- */
class GuideInfo extends YouTubeAdvertiseInfo {
  pure() {
    const blocks = [];
    if (this.argument.blockUpload) blocks.push(/upload/i);
    if (this.argument.blockImmersive) blocks.push(/immersive/i);
    if (!blocks.length) return this;

    for (const key of ["labelItems", "iconItems"]) {
      const list = this.message[key];
      if (!Array.isArray(list)) continue;
      for (let i = list.length - 1; i >= 0; i--) {
        let id = "";
        this.iterate(list[i], "browseId", (n) => { id = n.browseId ?? ""; return true; });
        if (id && blocks.some((re) => re.test(id))) { list.splice(i, 1); this.needProcess = true; }
      }
    }
    return this;
  }
}

/* -------------------------------- SETTING -------------------------------- */
class SettingInfo extends YouTubeAdvertiseInfo {
  pure() {
    for (const key of ["settingItems", "collectionItems"]) {
      for (const item of this.message[key] || []) {
        const r = item?.backgroundPlayBackSettingRenderer;
        if (!r) continue;
        r.backgroundPlayback = true;
        r.download = true;
        r.smartDownload = true;
        r.downloadQualitySelection = true;
        this.needProcess = true;
      }
    }
    return this;
  }
}

/* --------------------------------- SHORTS --------------------------------- */
class ShortsInfo extends YouTubeAdvertiseInfo {
  pure() {
    if (this.argument.blockShorts && Array.isArray(this.message.entries)) {
      this.message.entries = [];
      this.needProcess = true;
    }
    return this;
  }
}

/* ------------------------------ ENTRY POINT ------------------------------ */
(async () => {
  const url = env.url;
  let handler = null;

  if (/\/youtubei\/v1\/browse/.test(url)) handler = new BrowseInfo(Browse, "Browse");
  else if (/\/youtubei\/v1\/player/.test(url)) handler = new PlayerInfo(Player, "Player");
  else if (/\/youtubei\/v1\/next/.test(url)) handler = new FeedInfo(Next, "Next");
  else if (/\/youtubei\/v1\/search/.test(url)) handler = new FeedInfo(Search, "Search");
  else if (/\/youtubei\/v1\/reel\/reel_watch_sequence/.test(url)) handler = new ShortsInfo(Shorts, "Shorts");
  else if (/\/youtubei\/v1\/guide/.test(url)) handler = new GuideInfo(Guide, "Guide");
  else if (/\/youtubei\/v1\/(account\/get_setting|setting)/.test(url)) handler = new SettingInfo(Setting, "Setting");
  else if (/\/youtubei\/v1\/get_watch/.test(url)) handler = new WatchInfo(Watch, "Watch");
  else { env.exit(); return; }

  if (!handler.fromBinary(env.bodyBytes)) { env.exit(); return; }
  await handler.pure();
  handler.done();
})();
