// Bandeirinhas do idioma. O Windows não desenha emoji de bandeira (sai "BR" e "US" em letras), então elas são desenhadas
// em código, como o ícone da bandeja. Lógica pura: devolve os pixels; o main e a tela de configurações fazem a imagem.
import type { Lang } from './i18n'

/** Tamanho do bitmap (32×32 em escala 2 = 16×16 no menu). A bandeira ocupa a faixa do meio, na proporção 3:2. */
export const FLAG_SIZE = 32
const W = 30
const H = 20
const X0 = (FLAG_SIZE - W) / 2
const Y0 = (FLAG_SIZE - H) / 2

type RGB = readonly [number, number, number]

const GREEN: RGB = [0, 151, 57]
const YELLOW: RGB = [254, 221, 0]
const BLUE_BR: RGB = [1, 33, 105]
const RED: RGB = [178, 34, 52]
const WHITE: RGB = [255, 255, 255]
const BLUE_US: RGB = [60, 59, 110]

/** A cor de um pixel da bandeira (u e v de 0 a 1, do canto de cima à esquerda). */
function brazil(u: number, v: number): RGB {
  const dx = (u - 0.5) / 0.42
  const dy = (v - 0.5) / 0.38
  if ((u - 0.5) ** 2 + ((v - 0.5) * (H / W)) ** 2 <= 0.17 ** 2) return BLUE_BR
  return Math.abs(dx) + Math.abs(dy) <= 1 ? YELLOW : GREEN
}

function usa(u: number, v: number): RGB {
  if (u < 0.45 && v < 7 / 13) return BLUE_US
  return Math.floor(v * 13) % 2 === 0 ? RED : WHITE
}

/** Os pixels RGBA (o formato do `ImageData`) da bandeira de um idioma, com borda fina cinza. Fora dela, transparente. */
export function flagPixels(lang: Lang): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(FLAG_SIZE * FLAG_SIZE * 4)
  const paint = lang === 'pt' ? brazil : usa
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const edge = x === 0 || y === 0 || x === W - 1 || y === H - 1
      const [r, g, b] = edge ? ([120, 120, 120] as RGB) : paint((x + 0.5) / W, (y + 0.5) / H)
      buf.set([r, g, b, 255], ((Y0 + y) * FLAG_SIZE + X0 + x) * 4)
    }
  }
  return buf
}
