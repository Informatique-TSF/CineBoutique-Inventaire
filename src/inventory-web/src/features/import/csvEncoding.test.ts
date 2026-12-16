import { describe, expect, it } from "vitest"
import { decodeCsvBuffer } from "./csvEncoding"

const toArrayBuffer = (bytes: Uint8Array): ArrayBuffer =>
  bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer

const utf8Bytes = (text: string, withBom = false): ArrayBuffer => {
  const encoded = new TextEncoder().encode(text)
  if (!withBom) {
    return toArrayBuffer(encoded)
  }
  const bytes = new Uint8Array(encoded.length + 3)
  bytes.set([0xef, 0xbb, 0xbf], 0)
  bytes.set(encoded, 3)
  return toArrayBuffer(bytes)
}

// Extrait du catalogue MCS du 14/12/2026 : accents + ponctuation typographique (’ – …).
const MCS_CATALOGUE_SAMPLE = [
  "barcode_rfid;item;descr",
  "3700000000001;A-PINCEDESSIN;Pince à Dessin – Noir",
  "3700000000002;A-08TRANSBLA;Anapore - Sparadrap Transpore microperforé - Blanc",
  "3700000000003;A-LEATHSIGNAL;LEATHERMAN - Pince SIGNAL (avec étui) – vert aqua",
  "3700000000004;A-GAFFERNOIR;Gaffer l’original 50mm… Noir",
].join("\r\n")

describe("decodeCsvBuffer (détection automatique)", () => {
  it("lit en UTF-8 un fichier UTF-8 valide contenant de la ponctuation typographique", () => {
    const result = decodeCsvBuffer(utf8Bytes(MCS_CATALOGUE_SAMPLE))

    expect(result.detectedEncoding).toBe("utf-8")
    expect(result.text).toContain("Pince à Dessin – Noir")
    expect(result.text).toContain("Gaffer l’original 50mm… Noir")
    expect(result.text).not.toContain("Ã")
  })

  it("lit en UTF-8 un fichier UTF-8 avec BOM et retire le BOM", () => {
    const result = decodeCsvBuffer(utf8Bytes(MCS_CATALOGUE_SAMPLE, true))

    expect(result.detectedEncoding).toBe("utf-8")
    expect(result.text.startsWith("barcode_rfid;item;descr")).toBe(true)
    expect(result.text).toContain("avec étui")
  })

  it("lit toujours en Windows-1252 un CSV Excel qui n'est pas de l'UTF-8 (é = 0xE9)", () => {
    const prefix = new TextEncoder().encode("A-08TRANSBLA;Sparadrap microperfor")
    const suffix = new TextEncoder().encode(" - Blanc")
    const bytes = new Uint8Array(prefix.length + 1 + suffix.length)
    bytes.set(prefix, 0)
    bytes[prefix.length] = 0xe9
    bytes.set(suffix, prefix.length + 1)

    const result = decodeCsvBuffer(toArrayBuffer(bytes))

    expect(result.detectedEncoding).toBe("windows-1252")
    expect(result.text).toBe("A-08TRANSBLA;Sparadrap microperforé - Blanc")
  })
})
