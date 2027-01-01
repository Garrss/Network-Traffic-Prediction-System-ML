import models from '../infrastructure/models.json' with { type: 'json' }
import { historical } from '../infrastructure/historical.ts'
import { HOUR, features, validate } from './input.ts'
import { predict, residualBytes } from './predict.ts'
import { explainsPrediction, type Explanation, type Factor } from './explanation.ts'
import type { HourlyForecast } from '../../forecast/domain/forecast'

const keys = [
  'bytes_lag_1h','bytes_lag_24h','bytes_lag_168h','bytes_mean_24h','bytes_std_24h','observed_hours_24h',
  'hour_sin','hour_cos','weekday_sin','weekday_cos','is_weekend','is_listed_holiday',
  'n_flows_lag_1h','n_packets_lag_1h','tcp_udp_ratio_bytes_lag_1h','tcp_udp_ratio_packets_lag_1h',
  'dir_ratio_bytes_lag_1h','dir_ratio_packets_lag_1h','bytes_lag_2h','bytes_lag_3h','bytes_diff_1h',
  'bytes_mean_3h','bytes_mean_6h','lag1_to_mean24','log_inst_median_bytes',
]
const factorial = [1]
for(let i=1;i<=25;i++) factorial.push(i*factorial[i-1]!)
type Tree = typeof models.trees[number]

// Interventional TreeSHAP. A leaf is a conjunction of p required and q excluded
// features. Its Shapley coefficient is the probability of being pivotal.
export function treeEffects(tree:Tree, x:Float32Array, reference:Float32Array, out:Float64Array) {
  const path = new Map<number,boolean>()
  function visit(i:number,p:number,q:number) {
    if(tree.left[i]===-1) {
      const weight = Math.fround(tree.value[i]!)*factorial[p]!*factorial[q]!/factorial[p+q]!
      for(const [k,present] of path) out[k] = out[k]! + (present ? weight/p : -weight/q)
      return
    }
    const k=tree.feature[i]!
    const child=(v:number)=>(Number.isNaN(v)?tree.missing[i]:v<Math.fround(tree.value[i]!))?tree.left[i]!:tree.right[i]!
    const a=child(x[k]!), b=child(reference[k]!)
    if(a===b || path.has(k)) return visit(path.get(k)===false?b:a,p,q)
    path.set(k,true)
    visit(a,p+1,q)
    path.set(k,false)
    visit(b,p,q+1)
    path.delete(k)
  }
  visit(0,0,0)
}

const sigmoid=(v:number)=>1/(1+Math.exp(-v))
// Backpropagate the residual only. The last observation is already the baseline.
export function gradient(sequence:number[], weights:number[][]) {
  const [input,hidden,,,output] = weights
  const trace:{gates:Float32Array;cell:Float32Array}[]=[]
  residualBytes(sequence,weights,trace)
  let dh=Float64Array.from(output!)
  const dc=new Float64Array(32)
  const dx=new Float64Array(24)
  const dg=new Float64Array(128)
  for(let t=23;t>=0;t--) {
    const {gates,cell}=trace[t]!
    for(let j=0;j<32;j++) {
      const i=sigmoid(gates[j]!), f=sigmoid(gates[j+32]!), g=Math.tanh(gates[j+64]!), o=sigmoid(gates[j+96]!)
      const c=Math.tanh(f*cell[j]!+i*g)
      const d=dc[j]!+dh[j]!*o*(1-c*c)
      dg[j]=d*g*i*(1-i)
      dg[j+32]=d*cell[j]!*f*(1-f)
      dg[j+64]=d*i*(1-g*g)
      dg[j+96]=dh[j]!*c*o*(1-o)
      dc[j]=d*f
    }
    dh.fill(0)
    let sum=0
    for(let i=0;i<128;i++){
      sum+=dg[i]!*input![i]!
      for(let j=0;j<32;j++) dh[j]=dh[j]!+dg[i]!*hidden![32*i+j]!
    }
    dx[t]=sum/(1+sequence[t]!/1e9)
  }
  return dx
}

export function localExplanation(row:HourlyForecast, fusion:boolean):Explanation {
  const target=Date.parse(row.hourStart)
  const sample=historical(row.institutionId,target)
  const x=features(sample,'historical')
  const {sequence}=validate(sample,'historical')
  const model=fusion?'Fusion 50/50':'XGBoost'
  const result=predict(x,sequence,model)
  // Snapshot values are rounded. The local float32 LSTM can differ slightly
  // from the exported ensemble. Reject differences above 0.0003 MB in Fusion.
  if(sequence[23]!==row.previousBytes || Math.abs(result.xgb-row.xgbBytes)>1 ||
    Math.abs(result.bytes-row.predictedBytes)>(fusion?300:1) ||
    (fusion && (row.lstmBytes===null || Math.abs(result.lstm!-row.lstmBytes)>600))) throw Error('Snapshot mismatch')

  const xgbWeight=fusion ? 0.5 : 1, lstmWeight=1-xgbWeight
  const out=new Float64Array(25)
  let count=0, referenceCorrectionBytes=0, floorAdjustmentBytes=0
  for(let lag=1;lag<=24;lag++){
    const prior=historical(sample.id,target-lag*HOUR)
    if(validate(prior,'historical').error) continue
    const ref=features(prior,'historical')
    count++
    let base=models.base
    for(const tree of models.trees) {
      treeEffects(tree,x,ref,out)
      let i=0
      while(tree.left[i]!==-1) {
        const v=ref[tree.feature[i]!]!
        i=(Number.isNaN(v)?tree.missing[i]:v<Math.fround(tree.value[i]!))?tree.left[i]!:tree.right[i]!
      }
      base+=Math.fround(tree.value[i]!)
    }
    referenceCorrectionBytes+=base
  }
  if(!count) throw Error('Missing reference history')
  referenceCorrectionBytes*=1e9*xgbWeight/count
  const factors:Factor[]=keys.map((key,i)=>({source:'XGBoost',key,value:Number.isFinite(x[i])?x[i]!:null,
    contributionBytes:out[i]!*1e9*xgbWeight/count}))
  const treeDelta=referenceCorrectionBytes+factors.reduce((n,f)=>n+f.contributionBytes,0)
  floorAdjustmentBytes=Math.max(0,-row.previousBytes*xgbWeight-treeDelta)
  const mean=sequence.reduce((a,b)=>a+b,0)/24
  if(fusion) {
    const effects=new Float64Array(24)
    const weight=lstmWeight/models.members.length
    const steps=32
    for(const member of models.members) {
      referenceCorrectionBytes+=weight*residualBytes(sequence.map(()=>mean),member)
      floorAdjustmentBytes+=weight*Math.max(0,-row.previousBytes-residualBytes(sequence,member))
      for(let step=0;step<steps;step++){
        const grad=gradient(sequence.map(v=>mean+(v-mean)*(step+.5)/steps),member)
        sequence.forEach((v,i)=>{effects[i]=effects[i]!+weight*(v-mean)*grad[i]!/steps})
      }
    }
    sequence.forEach((value,i)=>factors.push({source:'LSTM',key:'bytes_lag_'+(24-i)+'h',value,contributionBytes:effects[i]!}))
  }
  const changeBytes=row.predictedBytes-row.previousBytes
  const numericalErrorBytes=changeBytes-referenceCorrectionBytes-floorAdjustmentBytes-factors.reduce((n,f)=>n+f.contributionBytes,0)
  const e={xgbWeight,lstmWeight,lstmReferenceBytes:fusion?mean:null,referenceCorrectionBytes,floorAdjustmentBytes,numericalErrorBytes,changeBytes,factors}
  if(!explainsPrediction(e,row.previousBytes,row.predictedBytes,model)) throw Error('Invalid attribution')
  return e
}
