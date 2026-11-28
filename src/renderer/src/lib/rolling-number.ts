export interface RollingCharacter {
  key: string
  char: string
  digit: number | null
}

/** 把格式化文本拆成稳定 key 的字符；数字位按从右往左的位置编号。 */
export function rollingCharacters(text: string): RollingCharacter[] {
  const characters = Array.from(text)
  let digits = 0
  for (const char of characters) {
    if (char >= '0' && char <= '9') digits += 1
  }

  let digitIndex = 0
  return characters.map((char, index) => {
    if (char < '0' || char > '9') {
      return { key: `static-${index}`, char, digit: null }
    }
    const place = digits - digitIndex - 1
    digitIndex += 1
    return { key: `digit-${place}`, char, digit: Number(char) }
  })
}
