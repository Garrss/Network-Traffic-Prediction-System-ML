import models from '../infrastructure/models.json' with { type: 'json' }
import type { Model } from './input'

const GB = 1e9
const sigmoid = (x: number) => 1 / (1 + Math.exp(-x))

// PyTorch single-layer LSTM gates in input, forget, cell, output order.
export function residualBytes(sequence: number[], weights: number[][], trace?: { gates: Float32Array; cell: Float32Array }[]) {
  const [input,hidden,bias,offset,output,intercept] = weights
  const h = new Float32Array(32)
  const c = new Float32Array(32)
  const gates = new Float32Array(128)
  for (const bytes of sequence) {
    const x = Math.fround(Math.log1p(bytes/GB))
    for (let i=0;i<128;i++) {
      let sum = input![i]!*x + bias![i]! + offset![i]!
      for (let j=0;j<32;j++) sum += hidden![32*i+j]!*h[j]!
      gates[i] = sum
    }
    trace?.push({gates:gates.slice(),cell:c.slice()})
    for (let i=0;i<32;i++) {
      c[i] = sigmoid(gates[i+32]!)*c[i]! + sigmoid(gates[i]!)*Math.tanh(gates[i+64]!)
      h[i] = sigmoid(gates[i+96]!)*Math.tanh(c[i]!)
    }
  }
  const residual = h.reduce((sum,v,i)=>sum+v*output![i]!,intercept![0]!)
  return residual*GB
}

export function predict(features: Float32Array, sequence: number[], choice: Model) {
  if (features.length!==25 || sequence.length!==24 || !Number.isFinite(sequence[23])) throw Error('Incomplete model input.')
  let residual = Math.fround(models.base)
  for (const tree of models.trees) {
    let i = 0
    while (tree.left[i] !== -1) {
      const v = features[tree.feature[i]!]!
      const left = Number.isNaN(v) ? tree.missing[i] : v < Math.fround(tree.value[i]!)
      i = left ? tree.left[i]! : tree.right[i]!
    }
    residual = Math.fround(residual + Math.fround(tree.value[i]!))
  }
  const xgb = Math.max(0, sequence[23]! + residual*GB)
  const lstm = sequence.every(Number.isFinite)
    ? models.members.reduce((sum,m)=>sum+Math.max(0,sequence[23]! + residualBytes(sequence,m)),0)/models.members.length : null
  const model = choice === 'Auto' ? lstm === null ? 'XGBoost Fallback' : 'Fusion 50/50' : choice
  if (lstm === null && (model === 'Fusion 50/50' || model === 'LSTM ensemble')) throw Error('This model needs 24 consecutive hours.')
  const bytes = model === 'Fusion 50/50' ? (lstm!+xgb)/2 : model === 'LSTM ensemble' ? lstm! : xgb
  return {model,bytes,xgb,lstm}
}
