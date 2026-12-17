// As bandeirinhas do menu da bandeja: os pixels vêm de `shared/flags.ts`, no formato que o Electron quer.
import type { Lang } from '../shared/i18n'
import { FLAG_SIZE, flagPixels } from '../shared/flags'

export { FLAG_SIZE }

/** Os pixels BGRA (o formato de `nativeImage.createFromBitmap`) da bandeira de um idioma. */
export function flagBitmap(lang: Lang): Buffer {
  const rgba = flagPixels(lang)
  const buf = Buffer.alloc(rgba.length)
  for (let i = 0; i < rgba.length; i += 4) buf.set([rgba[i + 2], rgba[i + 1], rgba[i], rgba[i + 3]], i)
  return buf
}
