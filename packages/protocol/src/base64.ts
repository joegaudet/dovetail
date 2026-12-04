// CRDT updates and state vectors are bytes. The protocol carries them as standard base64 text.

/** Encodes bytes as standard base64. */
export function toBase64(bytes: Uint8Array): string {
  let binary = ''
  // In chunks: `String.fromCharCode` takes each byte as an argument.
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  }
  return btoa(binary)
}

/** Decodes standard base64. Throws on text that is not base64. */
export function fromBase64(text: string): Uint8Array {
  let binary: string
  try {
    binary = atob(text)
  } catch {
    throw new Error('fromBase64: the text is not base64')
  }
  return Uint8Array.from(binary, char => char.charCodeAt(0))
}
