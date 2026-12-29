import { describe, expect, it } from "vitest";
import { decodeWav } from "../src/wav.js";

function pcmFmt(size: number, format = 1): Uint8Array {
  const bytes = new Uint8Array(size);
  const v = new DataView(bytes.buffer);
  v.setUint16(0, format, true);
  v.setUint16(2, 1, true);
  v.setUint32(4, 8000, true);
  v.setUint32(8, 16000, true);
  v.setUint16(12, 2, true);
  if (size >= 16) v.setUint16(14, 16, true);
  if (size >= 26 && format === 0xfffe) {
    v.setUint16(16, 22, true);
    v.setUint16(18, 16, true);
    v.setUint16(24, 1, true);
  }
  if (size >= 40 && format === 0xfffe) {
    bytes.set([0x10, 0, 0x80, 0, 0, 0xaa, 0, 0x38, 0x9b, 0x71], 30);
  }
  return bytes;
}

function chunk(id: number[] | string, body: Uint8Array, declaredSize = body.length): Uint8Array {
  const out = new Uint8Array(8 + body.length + (body.length & 1));
  out.set(typeof id === "string" ? Array.from(id, c => c.charCodeAt(0)) : id);
  new DataView(out.buffer).setUint32(4, declaredSize, true);
  out.set(body, 8);
  return out;
}

function wave(...chunks: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(12 + chunks.reduce((n, c) => n + c.length, 0));
  out.set([82, 73, 70, 70], 0); // RIFF
  new DataView(out.buffer).setUint32(4, out.length - 8, true);
  out.set([87, 65, 86, 69], 8); // WAVE
  let at = 12;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
}

describe("WAV format bounds", () => {
  const sample = new Uint8Array([0, 64]); // PCM16 0.5
  it("rejects a physically truncated fmt chunk with a decoder TypeError", () => {
    const wav = wave(chunk("fmt ", new Uint8Array(), 16));
    expect(() => decodeWav(wav)).toThrow(TypeError);
    expect(() => decodeWav(wav)).toThrow(/fmt chunk/);
  });

  it("does not read bitsPerSample from the next chunk ID", () => {
    const fakeBits = chunk([16, 0, 65, 66], new Uint8Array());
    const wav = wave(chunk("fmt ", pcmFmt(14)), fakeBits, chunk("data", sample));
    expect(() => decodeWav(wav)).toThrow(/fmt chunk/);
  });

  it("rejects an extensible fmt chunk whose subformat GUID is incomplete", () => {
    const wav = wave(chunk("fmt ", pcmFmt(26, 0xfffe)), chunk("data", sample));
    expect(() => decodeWav(wav)).toThrow(/fmt chunk/);
  });

  it("keeps complete extensible PCM16 working", () => {
    const wav = wave(chunk("fmt ", pcmFmt(40, 0xfffe)), chunk("data", sample));
    expect(decodeWav(wav).channels[0]?.[0]).toBe(0.5);
  });

  it("keeps normal PCM and unknown padded chunks working", () => {
    const wav = wave(chunk("fmt ", pcmFmt(16)), chunk("JUNK", new Uint8Array([7])), chunk("data", sample));
    expect(decodeWav(wav).channels[0]?.[0]).toBe(0.5);
  });
});
