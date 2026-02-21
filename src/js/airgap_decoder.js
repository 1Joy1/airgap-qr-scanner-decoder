/*
  Полный self-contained парсер UR:ETH-SIGN-REQUEST -> human summary
  Без внешних библиотек.
  Включает:
   - bytewords decode
   - CBOR decode (широкий набор типов)
   - parse ETH-SIGN-REQUEST fields (1..7)
   - RLP decode for legacy/typed tx (0x01/0x02)
   - extraction of gas/fee fields, calldata, to, value
   - decode of common contract methods (transfer/approve/transferFrom/...)
   - mapping token metadata via contractList[chainId][address]
   - returns summary object
*/

// ------------------------ Bytewords (256) (BCR-2020-012) ------------------------
const BYTEWORDS = [
  "able","acid","also","apex","aqua","arch","atom","aunt","away","axis","back","bald","barn","belt","beta","bias",
  "blue","body","brag","brew","bulb","buzz","calm","cash","cats","chef","city","claw","code","cola","cook","cost",
  "crux","curl","cusp","cyan","dark","data","days","deli","dice","diet","door","down","draw","drop","drum","dull",
  "duty","each","easy","echo","edge","epic","even","exam","exit","eyes","fact","fair","fern","figs","film","fish",
  "fizz","flap","flew","flux","foxy","free","frog","fuel","fund","gala","game","gear","gems","gift","girl","glow",
  "good","gray","grim","guru","gush","gyro","half","hang","hard","hawk","heat","help","high","hill","holy","hope",
  "horn","huts","iced","idea","idle","inch","inky","into","iris","iron","item","jade","jazz","join","jolt","jowl",
  "judo","jugs","jump","junk","jury","keep","keno","kept","keys","kick","kiln","king","kite","kiwi","knob","lamb",
  "lava","lazy","leaf","legs","liar","limp","lion","list","logo","loud","love","luau","luck","lung","main","many",
  "math","maze","memo","menu","meow","mild","mint","miss","monk","nail","navy","need","news","next","noon","note",
  "numb","obey","oboe","omit","onyx","open","oval","owls","paid","part","peck","play","plus","poem","pool","pose",
  "puff","puma","purr","quad","quiz","race","ramp","real","redo","rich","road","rock","roof","ruby","ruin","runs",
  "rust","safe","saga","scar","sets","silk","skew","slot","soap","solo","song","stub","surf","swan","taco","task",
  "taxi","tent","tied","time","tiny","toil","tomb","toys","trip","tuna","twin","ugly","undo","unit","urge","user",
  "vast","very","veto","vial","vibe","view","visa","void","vows","wall","wand","warm","wasp","wave","waxy","webs",
  "what","when","whiz","wolf","work","yank","yawn","yell","yoga","yurt","zaps","zero","zest","zinc","zone","zoom"
];
const fullMap = new Map();
const minimalMap = new Map();
for (let i=0;i<256;i++){
  const w = BYTEWORDS[i];
  fullMap.set(w.toUpperCase(), i);
  minimalMap.set((w[0]+w[w.length-1]).toUpperCase(), i);
}

// ------------------------ Вспомогательная: hex -> BigInt ------------------------
/**
 * hex может быть строки вида "0x...", либо без префикса, либо Uint8Array/Buffer hex-буфер
 * Возвращает BigInt (не строку).
 */
function hexToBigInt(hex) {
  if (hex === null || hex === undefined) return 0n;
  // если передан Uint8Array/ArrayBuffer/Buffer - преобразуем в hex строку
  if (typeof hex !== 'string') {
    try {
      // поддерживаем Uint8Array и Buffer
      const bytes = (hex instanceof Uint8Array) ? hex : new Uint8Array(hex);
      const s = Array.from(bytes).map(b => b.toString(16).padStart(2,'0')).join('');
      return s.length ? BigInt('0x' + s) : 0n;
    } catch (e) {
      return 0n;
    }
  }
  let s = hex.toString();
  if (s.startsWith('0x') || s.startsWith('0X')) s = s.slice(2);
  if (s === '') return 0n;
  return BigInt('0x' + s);
}

// ------------------------ CRC32 helpers ------------------------
function crc32Uint(buf) {
  // buf: Uint8Array
  let table = crc32Uint._table;
  if (!table) {
    table = new Uint32Array(256);
    for (let i=0;i<256;i++){
      let c = i;
      for (let k=0;k<8;k++){
        c = (c & 1) ? 0xEDB88320 ^ (c >>> 1) : (c >>> 1);
      }
      table[i] = c >>> 0;
    }
    crc32Uint._table = table;
  }
  let crc = 0xFFFFFFFF >>> 0;
  for (let i=0;i<buf.length;i++){
    const b = buf[i];
    crc = table[(crc ^ b) & 0xFF] ^ (crc >>> 8);
  }
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

// ------------------------ bytewords decode ------------------------
// decode Bytewords payload (try minimal first, then full)
// returns Uint8Array of decoded bytes (these bytes are ASCII hex + crc in ASCII)
function decodeBytewords(payload) {
  const s = payload.replace(/[^A-Z]/gi,'').toUpperCase();
  // try minimal (2-letter)
  if (s.length % 2 === 0) {
    let ok=true; const bytes=[];
    for (let i=0;i<s.length;i+=2){
      const v = minimalMap.get(s.substr(i,2));
      if (v===undefined){ ok=false; break; }
      bytes.push(v);
    }
    if (ok) return new Uint8Array(bytes);
  }
  // try full (4-letter)
  if (s.length % 4 === 0) {
    let ok=true; const bytes=[];
    for (let i=0;i<s.length;i+=4){
      const v = fullMap.get(s.substr(i,4));
      if (v===undefined){ ok=false; break; }
      bytes.push(v);
    }
    if (ok) return new Uint8Array(bytes);
  }
  throw new Error("payload does not match bytewords");
}

// ------------------------ asciiHex test ------------------------
function isAsciiHex(bytes) {
  for (let i=0;i<bytes.length;i++){
    const c = bytes[i];
    if (!((c>=0x30 && c<=0x39) || (c>=0x41 && c<=0x46) || (c>=0x61 && c<=0x66))) return false;
  }
  return true;
}

// ------------------------ hex / bytes helpers ------------------------
function hexToBytes(hex) {
  hex = hex.replace(/^0x/,'');
  if (hex.length % 2) hex = '0' + hex;
  const out = new Uint8Array(hex.length/2);
  for (let i=0;i<out.length;i++) out[i] = parseInt(hex.substr(i*2,2),16);
  return out;
}
function bytesToHex(b) {
  return Array.from(b).map(x=>x.toString(16).padStart(2,'0')).join('');
}

// ------------------------ CBOR decoder (expanded) ------------------------
function cborDecode(bytesInput) {
  // bytesInput: Uint8Array or array-like
  const bytes = bytesInput instanceof Uint8Array ? bytesInput : new Uint8Array(bytesInput);
  let pos = 0;

  function ensure(n){ if (pos + n > bytes.length) throw new Error("unexpected end of input"); }

  function readUInt(add) {
    if (add < 24) return add;
    if (add === 24) { ensure(1); return bytes[pos++]; }
    if (add === 25) { ensure(2); const v = (bytes[pos]<<8)|bytes[pos+1]; pos+=2; return v; }
    if (add === 26) { ensure(4); const v = (bytes[pos]<<24)|(bytes[pos+1]<<16)|(bytes[pos+2]<<8)|bytes[pos+3]; pos+=4; return v >>> 0; }
    if (add === 27) { ensure(8); let v=0n; for (let i=0;i<8;i++) v=(v<<8n)|BigInt(bytes[pos++]); if (v <= BigInt(Number.MAX_SAFE_INTEGER)) return Number(v); return v; }
    throw new Error("unsupported additional integer: "+add);
  }

  function decodeIndefBytes() {
    const parts = [];
    while(true) {
      if (pos >= bytes.length) throw new Error("indefinite bytes: EOF");
      if (bytes[pos] === 0xFF) { pos++; break; }
      const initial = bytes[pos++];
      const maj = initial>>5; const add = initial&0x1F;
      if (maj !== 2) throw new Error("indefinite bytes: chunk not bytes");
      const len = readUInt(add);
      for (let i=0;i<len;i++) parts.push(bytes[pos++]);
    }
    return new Uint8Array(parts);
  }

  function decodeIndefText() {
    let out = '';
    while(true) {
      if (pos >= bytes.length) throw new Error("indef text EOF");
      if (bytes[pos] === 0xFF) { pos++; break; }
      const initial = bytes[pos++];
      const maj = initial>>5; const add = initial&0x1F;
      if (maj !== 3) throw new Error("indef text: chunk not text");
      const len = readUInt(add);
      out += new TextDecoder().decode(bytes.slice(pos,pos+len));
      pos += len;
    }
    return out;
  }

  function float16(h) {
    const s = (h & 0x8000) >> 15;
    const e = (h & 0x7C00) >> 10;
    const f = h & 0x3FF;
    if (e === 0) return (s ? -1:1) * Math.pow(2, -14) * (f/1024);
    if (e === 0x1F) return f ? NaN : (s ? -Infinity:Infinity);
    return (s ? -1:1) * Math.pow(2, e-15) * (1 + f/1024);
  }

  function readFloat(add) {
    if (add === 25) { ensure(2); const h = (bytes[pos]<<8)|bytes[pos+1]; pos+=2; return float16(h); }
    if (add === 26) { ensure(4); const arr = new Uint8Array(bytes.slice(pos,pos+4)); const dv = new DataView(arr.buffer); const v = dv.getFloat32(0,false); pos+=4; return v; }
    if (add === 27) { ensure(8); const arr = new Uint8Array(bytes.slice(pos,pos+8)); const dv = new DataView(arr.buffer); const v = dv.getFloat64(0,false); pos+=8; return v; }
    throw new Error("unknown float add");
  }

  function decodeItem() {
    if (pos >= bytes.length) throw new Error("unexpected end");
    const initial = bytes[pos++];
    const major = initial >> 5;
    const add = initial & 0x1F;

    if (major === 0) return readUInt(add);
    if (major === 1) { const n = readUInt(add); if (typeof n === 'bigint') return -1n - n; return -1 - n; }
    if (major === 2) {
      if (add === 31) return { type:'bytes', data: decodeIndefBytes() };
      const len = readUInt(add);
      const s = bytes.slice(pos, pos+len); pos+=len;
      return { type:'bytes', data: s };
    }
    if (major === 3) {
      if (add === 31) return decodeIndefText();
      const len = readUInt(add);
      const s = new TextDecoder().decode(bytes.slice(pos,pos+len)); pos+=len;
      return s;
    }
    if (major === 4) {
      if (add === 31) {
        const arr = [];
        while(true) { if (bytes[pos] === 0xFF) { pos++; break; } arr.push(decodeItem()); }
        return arr;
      }
      const len = readUInt(add);
      const arr = [];
      for (let i=0;i<len;i++) arr.push(decodeItem());
      return arr;
    }
    if (major === 5) {
      if (add === 31) {
        const obj = {};
        while(true) { if (bytes[pos] === 0xFF) { pos++; break; } const k = decodeItem(); const v = decodeItem(); obj[k] = v; }
        return obj;
      }
      const len = readUInt(add);
      const obj = {};
      for (let i=0;i<len;i++) {
        const k = decodeItem();
        const v = decodeItem();
        obj[k] = v;
      }
      return obj;
    }
    if (major === 6) {
      const tag = readUInt(add);
      const value = decodeItem();
      if ((tag === 2 || tag === 3) && value && value.type === 'bytes') {
        // bignum
        let bi = 0n;
        for (let i=0;i<value.data.length;i++) bi = (bi<<8n) | BigInt(value.data[i]);
        return tag === 3 ? -1n - bi : bi;
      }
      if (tag === 24 && value && value.type === 'bytes') {
        try { return cborDecode(value.data); } catch(e){ return { tag, value }; }
      }
      return { tag, value };
    }
    if (major === 7) {
      if (add === 20) return false;
      if (add === 21) return true;
      if (add === 22) return null;
      if (add === 23) return undefined;
      if (add === 24) { ensure(1); const v = bytes[pos++]; return { simple: v }; }
      if (add === 25 || add === 26 || add === 27) return readFloat(add);
      if (add === 31) throw new Error("break in invalid position");
      throw new Error("unsupported simple/float add="+add);
    }
    throw new Error("unsupported major type "+major);
  }

  const res = decodeItem();
  return res;
}

// ------------------------ parse UR:ETH-SIGN-REQUEST ------------------------
function parseUR(urString) {
  const m = urString.match(/^UR:([^\/]+)\/(.+)$/i);
  if (!m) throw new Error("not a UR string");
  const type = m[1];
  const payload = m[2];
  // decode bytewords -> bytes (these bytes are ASCII hex + crc)
  const decoded = decodeBytewords(payload); // Uint8Array
  if (decoded.length < 4) throw new Error("decoded too short");
  // console.log('payload',payload); console.log('decoded',decoded);

  // ascii hex case
  if (isAsciiHex(decoded)) {
    // convert to string (ASCII)
    const ascii = new TextDecoder().decode(decoded);
    if (ascii.length < 8) throw new Error("too short ascii after bytewords decode");
    const crcGivenHex = ascii.slice(-8).toLowerCase();
    const hexPart = ascii.slice(0, -8).toLowerCase();
    // verify CRC32 on the ascii hexPart bytes (CRC computed on bytes of hex string)
    const asciiBytes = new TextEncoder().encode(hexPart);
    const crcCalc = crc32Uint(asciiBytes).toString(16).padStart(8,'0');
    if (crcCalc !== crcGivenHex) throw new Error("CRC mismatch (ascii mode): calculated " + crcCalc + " but got " + crcGivenHex);
    // now hexPart is hex of CBOR bytes
    const cborBytes = hexToBytes(hexPart);
    // decode CBOR (basic)
    const parsed = cborDecode(cborBytes);
    return { type, mode: "ascii-hex", cborBytes, parsed };
  }

  // binary case: [cbor bytes] + 4 byte CRC (little-endian)
  if (decoded.length >= 4) {
    const dataLen = decoded.length - 4;
    const dataPart = decoded.slice(0, dataLen);
    const crcBytes = decoded.slice(dataLen);
    // CRC stored little-endian: crcBytes[0] is LSB
    // const crcGiven = (crcBytes[0]) | (crcBytes[1]<<8) | (crcBytes[2]<<16) | (crcBytes[3]<<24);
    // CRC записан little-endian, читаем в big-endian
    const crcGiven = (crcBytes[3]) | (crcBytes[2] << 8) | (crcBytes[1] << 16) | (crcBytes[0] << 24);

    const crcCalc = crc32Uint(dataPart) >>> 0;
    if ((crcCalc >>> 0) !== (crcGiven >>> 0)) {
      throw new Error("CRC mismatch (binary mode): calculated " + crcCalc.toString(16).padStart(8,'0') + " but got " + (crcGiven>>>0).toString(16).padStart(8,'0'));
    }
    const parsed = cborDecode(dataPart);
    return { type, mode: "binary", cborBytes: dataPart, parsed };
  }

  throw new Error("Unknown decoded format");
}

// ------------------------ decode ETH SIGN REQUEST ------------------------
function decodeEthSignRequest(parsedCbor) {
  // parsedCbor — object returned by cborDecode
  const out = { type: "ETH-SIGN-REQUEST" };

  // requestId = tag 37 (UUID) under key "1"
  if (parsedCbor["1"] && parsedCbor["1"].tag === 37) {
    out.requestId = bytesToHex(parsedCbor["1"].value.data || []);
  }

  // signData under key "2"
  if (parsedCbor["2"] && parsedCbor["2"].type === 'bytes') {
    out.signDataHex = "0x" + bytesToHex(parsedCbor["2"].data);
  }

  // dataType key 3
  // eth-transaction-data = 1; legacy transaction rlp encoding of unsigned transaction data
  // eth-typed-data = 2; EIP-712 typed signing data
  // eth-raw-bytes=3;   for signing message usage, like EIP-191 personal_sign data
  // eth-typed-transaction=4; EIP-2718 typed transaction of unsigned transaction data
  const dataTypeMap = { 1:"eth-transaction-data",2:"eth-typed-data",3:"eth-raw-bytes",4:"eth-typed-transaction" };
  if (parsedCbor["3"] !== undefined) out.dataType = dataTypeMap[parsedCbor["3"]] || ("unknown("+parsedCbor["3"]+")");

  // chainId key 4
  if (parsedCbor["4"] !== undefined) out.chainId = Number(parsedCbor["4"]);

  // derivationPath key 5 (tag 304)
  if (parsedCbor["5"] && parsedCbor["5"].tag === 304) {
    const pathArr = parsedCbor["5"].value["1"]; // alternating index/hardened
    const fp = parsedCbor["5"].value["2"];
    const segs = [];
    for (let i=0;i<pathArr.length;i+=2){ segs.push(String(pathArr[i]) + (pathArr[i+1] ? "'" : "")); }
    out.derivationPath = "m/" + segs.join("/");
    out.fingerprint = typeof fp === 'number' ? fp.toString(16).padStart(8,'0') : (fp ? fp.toString() : null);
  }

  // address (sender) key 6 — optional (byte string)
  if (parsedCbor["6"] && parsedCbor["6"].type === 'bytes') {
    out.address = "0x" + bytesToHex(parsedCbor["6"].data);
  }

  // origin key 7
  if (parsedCbor["7"]) out.origin = parsedCbor["7"];

  return out;
}

// ------------------------ RLP decoder used for signDataHex ------------------------
function rlpDecodeBytes(bytes, start=0) {
  // bytes: Uint8Array
  function readLength(pos, lenOfLen) {
    if (lenOfLen === 0) return { len: 0, newPos: pos };
    if (pos + lenOfLen > bytes.length) throw new Error("RLP length overflow");
    let l = 0;
    for (let i=0;i<lenOfLen;i++) l = (l<<8) + bytes[pos+i];
    return { len: l, newPos: pos + lenOfLen };
  }

  function decodeAt(pos) {
    if (pos >= bytes.length) throw new Error("RLP out of range");
    const b = bytes[pos];

    if (b <= 0x7f) {
      return { data: new Uint8Array([b]), newPos: pos+1 };
    }
    if (b <= 0xb7) {
      const strLen = b - 0x80;
      if (strLen === 0) return { data: new Uint8Array(0), newPos: pos+1 };
      const start = pos+1;
      return { data: bytes.slice(start, start+strLen), newPos: start+strLen };
    }
    if (b <= 0xbf) {
      const lenOfLen = b - 0xb7;
      const { len: strLen, newPos } = readLength(pos+1, lenOfLen);
      return { data: bytes.slice(newPos, newPos+strLen), newPos: newPos + strLen };
    }
    if (b <= 0xf7) {
      const listLen = b - 0xc0;
      let cur = pos+1;
      const end = cur + listLen;
      const items = [];
      while (cur < end) {
        const it = decodeAt(cur);
        items.push(it.data);
        cur = it.newPos;
      }
      if (cur !== end) throw new Error("RLP list length mismatch");
      return { data: items, newPos: end };
    }
    // long list
    const lenOfLen = b - 0xf7;
    const { len: listLen, newPos } = readLength(pos+1, lenOfLen);
    let cur = newPos;
    const end = cur + listLen;
    const items = [];
    while (cur < end) {
      const it = decodeAt(cur);
      items.push(it.data);
      cur = it.newPos;
    }
    if (cur !== end) throw new Error("RLP long list mismatch");
    return { data: items, newPos: end };
  }

  return decodeAt(start);
}

// ------------------------ parse signDataHex (typed / legacy) ------------------------
function parseSignDataHex(signDataHex) {
  if (!signDataHex) return { kind: "empty" };
  const bytes = hexToBytes(signDataHex);
  if (bytes.length === 0) return { kind: "empty" };
  const first = bytes[0];

  // typed tx?
  if (first === 0x01 || first === 0x02) {
    const txType = first;
    const rlpBytes = bytes.slice(1);
    const { data: decoded } = rlpDecodeBytes(rlpBytes, 0);
    // For EIP-1559 (type 0x02): [chainId, nonce, maxPriorityFeePerGas, maxFeePerGas, gasLimit, to, value, data, accessList, v, r, s]
    if (txType === 0x02) {
      const chainId = decoded[0] instanceof Uint8Array ? Number(hexToBigInt("0x"+bytesToHex(decoded[0]))) : Number(decoded[0]||0);
      const nonce = decoded[1];
      const maxPriorityFeePerGas = decoded[2];
      const maxFeePerGas = decoded[3];
      const gasLimit = decoded[4];
      const to = decoded[5];
      const value = decoded[6];
      const dataBuf = decoded[7];

      return {
        kind: "typed",
        txType,
        chainId,
        nonce: nonce ? hexToBigInt("0x"+bytesToHex(nonce)) : "0",
        maxPriorityFeePerGas: maxPriorityFeePerGas ? hexToBigInt("0x"+bytesToHex(maxPriorityFeePerGas)) : "0",
        maxFeePerGas: maxFeePerGas ? hexToBigInt("0x"+bytesToHex(maxFeePerGas)) : "0",
        gasLimit: gasLimit ? hexToBigInt("0x"+bytesToHex(gasLimit)) : "0",
        to: to instanceof Uint8Array ? "0x"+bytesToHex(to) : null,
        value: value instanceof Uint8Array ? "0x"+bytesToHex(value) : "0x0",
        data: dataBuf instanceof Uint8Array ? "0x"+bytesToHex(dataBuf) : "0x",
        rawRlp: rlpBytes
      };
    } else {
      // other typed variant (0x01) similar handling could be added
      return { kind: "typed", txType, rawRlp: rlpBytes };
    }
  }

  // legacy RLP
  const { data: decodedArr } = rlpDecodeBytes(bytes, 0);
  if (Array.isArray(decodedArr)) {
    const nonce = decodedArr[0], gasPrice = decodedArr[1], gasLimit = decodedArr[2], to = decodedArr[3];
    const value = decodedArr[4], dataBuf = decodedArr[5], v = decodedArr[6], r = decodedArr[7], s = decodedArr[8];
    return {
      kind: "legacy",
      nonce: nonce ? hexToBigInt("0x"+bytesToHex(nonce)) : "0",
      gasPrice: gasPrice ? hexToBigInt("0x"+bytesToHex(gasPrice)) : "0",
      gasLimit: gasLimit ? hexToBigInt("0x"+bytesToHex(gasLimit)) : "0",
      to: to instanceof Uint8Array ? "0x"+bytesToHex(to) : null,
      value: value instanceof Uint8Array ? "0x"+bytesToHex(value) : "0x0",
      data: dataBuf instanceof Uint8Array ? "0x"+bytesToHex(dataBuf) : "0x",
      v: v ? ("0x"+bytesToHex(v)) : null,
      r: r ? ("0x"+bytesToHex(r)) : null,
      s: s ? ("0x"+bytesToHex(s)) : null,
      rawRlp: bytes
    };
  }

  return { kind: "raw", data: "0x"+bytesToHex(bytes) };
}

// ------------------------ decode common contract calls ------------------------
function decodeEthereumCall(calldataHex) {
  if (!calldataHex || calldataHex === "0x") return { type: "none" };
  const clean = calldataHex.replace(/^0x/,'').toLowerCase();
  if (clean.length < 8) return { type: "none" };
  const selector = clean.slice(0,8);
  const argsHex = clean.slice(8);
  const selectorMap = {
    "a9059cbb": { name:"transfer", inputs:["address","uint256"], desc_ru:"Перевод токенов" },
    "095ea7b3": { name:"approve", inputs:["address","uint256"], desc_ru:"Разрешение адресу распоряжаться токенами" },
    "23b872dd": { name:"transferFrom", inputs:["address","address","uint256"], desc_ru:"Позволяет третьей стороне перевести токены от одного адреса к другому, если первый адрес заранее сделал approve." },
    "40c10f19": { name:"mint", inputs:["address","uint256"], desc_ru:"Создать (выпустить) новые токены." },
    "42966c68": { name:"burn", inputs:["uint256"], desc_ru:"Уничтожить часть токенов, уменьшив общее предложение." },
    "39509351": { name:"increaseAllowance", inputs:["address","uint256"], desc_ru:"Увеличить разрешение (allowance) для стороннего адреса (спендера)" }
  };
  const fn = selectorMap[selector];
  if (!fn) return { type:"unknown", functionSelector: selector };

  const chunks = argsHex.match(/.{1,64}/g) || [];
  const parsedArgs = [];
  for (let i=0;i<fn.inputs.length;i++){
    const typ = fn.inputs[i];
    const hex = chunks[i] || "0".repeat(64);
    if (typ === "address") parsedArgs.push("0x"+hex.slice(24));
    else if (typ === "uint256") parsedArgs.push(BigInt("0x"+hex).toString());
    else parsedArgs.push("0x"+hex);
  }
  // Описание берем из переводов
  const desc = (typeof t === 'function') ? t('contractFunctions.' + fn.name) : fn.name;
  const out = { type: "contract_call", function: fn.name+'('+fn.inputs.join(', ')+')', functionName: fn.name, functionSelector: selector, args: parsedArgs, description: desc };

  switch (selector) {
    case "a9059cbb": {
      out.to_address = parsedArgs[0];
      out.amount = parsedArgs[1];
      break;
    }
    case "095ea7b3": {
      out.spender_address = parsedArgs[0];
      out.amount = parsedArgs[1];
      break;
    }
    case "23b872dd": {
      out.from_address = parsedArgs[0];
      out.to_address = parsedArgs[1];
      out.amount = parsedArgs[2];
      break;
    }
    case "40c10f19": {
      out.to_address = parsedArgs[0];
      out.amount = parsedArgs[1];
      break;
    }
    case "42966c68": {
      out.amount = parsedArgs[0];
      break;
    }
    case "39509351": {
      out.spender_address = parsedArgs[0];
      out.amount = parsedArgs[1];
      break;
    }
  }

  return out;
}

/**
 * formatTokenAmount
 * raw — строка или BigInt (raw wei-like value)
 * decimals — число десятичных знаков токена (например 18)
 * Возвращает строку вида "123.456" или "0" если 0
 */
function formatTokenAmount(raw, decimals) {
  const dec = Number(decimals || 0);
  const bi = (typeof raw === "bigint") ? raw : BigInt(String(raw));
  if (bi === 0n) return "0";
  const neg = bi < 0n;
  const abs = neg ? -bi : bi;
  const s = abs.toString().padStart(dec + 1, "0"); // гарантируем длину
  const intPart = s.slice(0, -dec) || "0";
  let frac = s.slice(-dec);
  // убрать trailing zeros в дробной части
  frac = frac.replace(/0+$/, "");
  const result = frac ? `${intPart}.${frac}` : intPart;
  return neg ? `-${result}` : result;
}




// ------------------------ build summary ------------------------
function buildFullSummaryFromUR(urString) {
  const parsedUR = parseUR(urString);
  if (parsedUR.type.toUpperCase() !== "ETH-SIGN-REQUEST") {
    throw new Error("Not ETH-SIGN-REQUEST");
  }
  const ethReq = decodeEthSignRequest(parsedUR.parsed);

  const signDataHex = ethReq.signDataHex || null;
  const parsedTx = signDataHex ? parseSignDataHex(signDataHex) : { kind: "empty" };

  // console.log('parsedUR',parsedUR);
  // console.log('ethReq',ethReq);

  // base summary
  const summary = {
    requestId: ethReq.requestId || null,
    dataType: ethReq.dataType || null,
    origin: ethReq.origin || null,
    derivationPath: ethReq.derivationPath || null,
    fingerprint: ethReq.fingerprint || null,
    fromAddress: ethReq.address || null, // direct from UR if present (field 6)
    chainId: ethReq.chainId || parsedTx.chainId || null,
    parsedTxKind: parsedTx.kind || null,
    txDetails: null,
    call: null,
    token: null
  };

  // chain meta
  const chainMeta = summary.chainId ? (CHAIN_LIST[summary.chainId] || null) : null;
  if (chainMeta) summary.network = chainMeta.network;
  if (chainMeta) summary.networkShort = chainMeta.short;
  if (chainMeta) summary.networkNativeToken = chainMeta.nativeSymbol;

  // fill txDetails and fee
  if (parsedTx.kind === "typed") {
    summary.txDetails = {
      txType: parsedTx.txType,
      nonce: parsedTx.nonce ? parsedTx.nonce.toString() : "0",
      to: parsedTx.to,
      value: parsedTx.value,
      data: parsedTx.data,
      gasLimit: parsedTx.gasLimit ? parsedTx.gasLimit.toString() : "0",
      maxFeePerGas: parsedTx.maxFeePerGas ? parsedTx.maxFeePerGas.toString() : "0",
      maxPriorityFeePerGas: parsedTx.maxPriorityFeePerGas ? parsedTx.maxPriorityFeePerGas.toString() : "0",
      estimatedTotalFeeWei: (BigInt(parsedTx.gasLimit || "0") * BigInt(parsedTx.maxFeePerGas || "0")).toString()
    };
  } else if (parsedTx.kind === "legacy") {
    summary.txDetails = {
      txType: "legacy",
      nonce: parsedTx.nonce ? parsedTx.nonce.toString() : "0",
      to: parsedTx.to,
      value: parsedTx.value,
      data: parsedTx.data,
      gasLimit: parsedTx.gasLimit ? parsedTx.gasLimit.toString() : "0",
      gasPrice: parsedTx.gasPrice ? parsedTx.gasPrice.toString() : "0",
      estimatedTotalFeeWei: (BigInt(parsedTx.gasLimit || "0") * BigInt(parsedTx.gasPrice || "0")).toString(),
      v: parsedTx.v || null, r: parsedTx.r || null, s: parsedTx.s || null
    };
  } else {
    summary.txDetails = { txType: parsedTx.kind, raw: parsedTx.data || null };
  }

  // decode calldata if present (contract call)
  const calldata = summary.txDetails?.data || null;
  if (calldata && calldata !== "0x") {
    const call = decodeEthereumCall(calldata);
    summary.call = call;
    // try map contract metadata
    const toLower = (summary.txDetails && summary.txDetails.to) ? summary.txDetails.to.toLowerCase() : null;
    if (toLower) summary.call.contractAddress = toLower;

    const contractMeta = (summary.chainId && CONTRACT_LIST[summary.chainId] && toLower) ? CONTRACT_LIST[summary.chainId][toLower] : null;

    if (call && 'amount' in call) summary.call.amountHuman = null;
    if (contractMeta) {
      summary.token = { symbol: contractMeta.abbr, name: contractMeta.name, decimals: contractMeta.decimals, contractAddress: toLower };
      try {
        const decimals = Number(contractMeta.decimals);
        summary.call.amountHuman = formatTokenAmount(BigInt(call.amount), decimals);
      } catch(e) {
        console.error(e);
      }
    }
  } else {
    // native transfer (no calldata) — amount available in txDetails.value
    if (summary.txDetails && summary.txDetails.value) {
      summary.nativeTransfer = {
        to: summary.txDetails.to,
        amountWeiHex: summary.txDetails.value,
        amountWei: BigInt(summary.txDetails.value || "0x0").toString(),
      };
      if (chainMeta) {
        // optionally convert wei to native unit dividing by 1e18
        try {
          const nativeDecimals = (chainMeta.nativeDecimals) ? Number(chainMeta.nativeDecimals) : 18;
          summary.nativeTransfer.amountHuman = formatTokenAmount(BigInt(summary.txDetails.value || "0x0"), nativeDecimals);
          // summary.nativeTransfer.tokenSymbol = chainMeta.nativeSymbol || '???';
          summary.token = { symbol: chainMeta.nativeSymbol, name: chainMeta.nativeSymbol, decimals: Number(chainMeta.nativeDecimals) };
        } catch(e) { console.error(e); summary.nativeTransfer.amountHuman = null; }
      }
    }
  }

  // Return the assembled summary
  return summary;
}

// ------------------------ Example usage ------------------------
// (function testExample(){
//   // Place your UR string here
//   const ur = "";
//   try {
//     const summary = buildFullSummaryFromUR(ur);
//     console.log("SUMMARY:", summary);
//   } catch(e) {
//     console.error("Parse error:", e.message);
//   }
// })();

document.body.addEventListener('click', (event) => {
  if (event.target.id !== 'decodeBtn') return;
  const outDiv = document.getElementById('result_decode');
  outDiv.innerHTML = '';

  let input_val = document.getElementById('input').value.trim();

  try {
    const summary = buildFullSummaryFromUR(input_val);
    // console.log("SUMMARY:", summary);
    if (!summary) {
      outDiv.innerHTML = `<span data-i18n="errors.notSummary" style="padding: 1.5em 0 0 0;display: inline-block;">${t('errors.notSummary')}</span>`;
      return;
    }

    const card = document.createElement('div');
    card.className = 'card';

    const card_header = document.createElement('h2');
    card_header.setAttribute('data-i18n', 'decode.result');
    card_header.textContent = t('decode.result');
    outDiv.appendChild(card_header);

    let innerHTML = '';
    innerHTML += `<div class="field-wrap field-wrap-contract-type">`;
      let chain_style = '';
      // if(summary.networkShort === 'ETH') chain_style = 'eth-style-label';
      // else if(summary.networkShort === 'BSC') chain_style = 'bnb-style-label';
      innerHTML += `<div class="network-type text-bold text-darkgrey">${CHAIN_LIST_LOGO[summary.chainId] ? CHAIN_LIST_LOGO[summary.chainId].networkLogo : ''}<i class="${chain_style}">${summary.network ? summary.network + ' (' + summary.networkShort + ')' : 'chainId:' + summary.chainId}</i></div>`;

      const txTypeLabel = summary.call?.function ? t('decode.contractCall') : t('decode.nativeTransfer');
      innerHTML += `<h3 class="contract-type"><span data-i18n="decode.type">${t('decode.type')}</span> ${txTypeLabel}</h3>`;

      if(summary.call?.function) innerHTML += `<div class="contract-description text-bold ">${summary.token?.name ? summary.token.name+':' : `<span class="text-danger" data-i18n="decode.unknownContract">${t('decode.unknownContract')}</span>:`} <span class="text-blue">${summary.call.function}</span></div>`;
      if(summary.call?.description) innerHTML += `<div class="contract-description "><i data-i18n="contractFunctions.${summary.call.functionName}">${summary.call.description}</i></div>`;

      if(summary.call?.contractAddress) innerHTML += `
        <div class="field-wrap_grid field-wrap-js contract-description text-darkred">
          <span class="label" data-i18n="decode.contractAddress">${t('decode.contractAddress')}</span>
          <span class="address">${summary.call.contractAddress}</span>
        </div>
      `;
    innerHTML += `</div>`;

    innerHTML += `
      <div class="field-wrap_grid field-wrap-js">
        <span class="label" data-i18n="decode.sender">${t('decode.sender')}</span>
        <span class="address">${summary.fromAddress || '---'}</span>
      </div>
    `;

    if(summary.call?.from_address) innerHTML += `
      <div class="field-wrap_grid field-wrap-js">
        <span class="label" data-i18n="decode.allowFrom">${t('decode.allowFrom')}</span>
        <span class="address">${summary.call.from_address}</span>
      </div>
    `;

    let label = t('decode.recipient');
    let labelKey = 'decode.recipient';
    let to_address = '';
    if(summary.nativeTransfer) to_address = summary.nativeTransfer.to || '';
    else if(summary.call) to_address = summary.call.to_address || summary.call.spender_address || '';
    if(summary.call?.spender_address) {
      label = t('decode.allowTo');
      labelKey = 'decode.allowTo';
    }
    innerHTML += `
      <div class="field-wrap_grid field-wrap-js">
        <span class="label" data-i18n="${labelKey}">${label}</span>
        <span class="address">${to_address ||  ''}</span>
      </div>
    `;

    let amountStr = '???';
    let amount = 0;
    let tokenLogo = '';

    if(summary.nativeTransfer) {
      amount = BigInt(summary.nativeTransfer.amountWei) || 0;
      amountStr = summary.nativeTransfer.amountHuman || '???';
      tokenLogo = CHAIN_LIST_LOGO[summary.chainId] ? '<span class="token_logo">'+CHAIN_LIST_LOGO[summary.chainId].networkLogo + '</span>' : '';
    }
    else if(summary.call) {
      amount = BigInt(summary.call.amount) || 0;
      const warningText = t('decode.unknownContractWarning');
      amountStr = summary.call.amountHuman || '<span class="text-danger"> ≅ </span>'+formatTokenAmount(amount, 18) +`<span title="${warningText}" class="text-danger"> ⚠️ [18?]</span>`;
      tokenLogo = summary?.token?.symbol ? '<span class="token_logo">'+TOKENS_LIST_LOGO[summary.token.symbol] + '</span>' : '';
    }
    const MAX_UINT256 = 115792089237316195423570985008687907853269984665640564039457584007913129639935n;
    if(amount >= MAX_UINT256) {
      amountStr = `<span class="text-danger" data-i18n="decode.unlimited">${t('decode.unlimited')}</span>`;
    }
    innerHTML += `
      <div class="field-wrap d-flex"><strong><span data-i18n="decode.amount">${t('decode.amount')}</span> ${amountStr} ${summary?.token?.symbol || t('decode.unknownToken')} </strong>${tokenLogo}</div>
    `;

    let gasPriceStr = '';
    let maxPriorityPriceStr = '';
    if (summary.txDetails?.gasPrice || summary.txDetails?.maxFeePerGas) {
      gasPriceStr = formatTokenAmount((summary.txDetails?.gasPrice || summary.txDetails?.maxFeePerGas), 9)+' Gwey';
    }
    if (summary.txDetails?.maxPriorityFeePerGas) {
      maxPriorityPriceStr = `(<span data-i18n="decode.minerTip">${t('decode.minerTip')}</span> `+formatTokenAmount(summary.txDetails?.maxPriorityFeePerGas, 9) + ' Gwei)';
    }

    let fee = summary.txDetails?.estimatedTotalFeeWei || '';
    if (fee && CHAIN_LIST[summary.chainId]?.nativeDecimals)
      fee = formatTokenAmount(fee, CHAIN_LIST[summary.chainId].nativeDecimals) + ' ' + CHAIN_LIST[summary.chainId].nativeSymbol;

    innerHTML += `
      <div style="font-size: 12px;"><strong data-i18n="decode.fee">${t('decode.fee')}</strong> <i>${fee} </i></div>
      <div style="font-size: 12px;"><strong data-i18n="decode.gasLimit">${t('decode.gasLimit')}</strong> <i>${summary.txDetails?.gasLimit || ''}</i></div>
      <div style="font-size: 12px;"><strong data-i18n="decode.gasPrice">${t('decode.gasPrice')}</strong> <i>${gasPriceStr} ${maxPriorityPriceStr}</i></div>
      <div style="font-size: 12px;"><strong data-i18n="decode.operation">${t('decode.operation')}</strong> ${summary.txDetails?.nonce || ''}</div>
    `;

    innerHTML += `<div style="margin-bottom: 15px;"></div>`;

    innerHTML += `
      <details>
        <summary class="field-wrap" data-i18n="decode.showFullData">${t('decode.showFullData')}</summary>
        <pre class="code-block">${JSON.stringify(summary, null, 2)}</pre>
      </details>
      <div style="margin-bottom: 15px;"></div>
      `;
    innerHTML += `
      <div style="font-size: 12px;"><strong data-i18n="decode.fingerprint">${t('decode.fingerprint')}</strong><i> ${summary.fingerprint || ''}</i></div>
    `;

    card.innerHTML = innerHTML;
    outDiv.appendChild(card);
  } catch(e) {
    console.error('e',e);
    outDiv.innerHTML = `<span data-i18n="errors.decodingError" style="padding: 1.5em 0 0 0;display: inline-block;">${t('errors.decodingError')}</span> ` + e.message;
  }
});