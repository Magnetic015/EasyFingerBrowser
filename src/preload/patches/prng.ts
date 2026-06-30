/**
 * 确定性伪随机数生成器 (Linear Congruential Generator)
 * 同一指纹配置 → 同一种子 → 完全相同的噪声模式
 * 避免每次打开窗口指纹不同（引起检测怀疑）
 */

// Jenkins one-at-a-time hash: string → number
export function hashCode(str: string): number {
  let hash = 0
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i)
    hash = ((hash << 5) - hash) + char
    hash |= 0 // Convert to 32-bit integer
  }
  return hash >>> 0 // Ensure unsigned
}

// 带种子的 LCG 伪随机数生成器
export function createPRNG(seed: number) {
  let state = seed % 2147483647
  if (state <= 0) state += 2147483646

  return {
    /** returns [0, 1) */
    next(): number {
      state = (state * 16807) % 2147483647
      return (state - 1) / 2147483646
    },
    /** returns integer in [min, max] inclusive */
    nextInt(min: number, max: number): number {
      return min + Math.floor(this.next() * (max - min + 1))
    },
    /** returns float in [min, max) */
    nextFloat(min: number, max: number): number {
      return min + this.next() * (max - min)
    },
  }
}
