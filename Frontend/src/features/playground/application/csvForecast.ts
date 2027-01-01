import { features,validate,type Input,type Model } from './input.ts'
import { windowFor } from './csvReplay.ts'
import { predict } from './predict.ts'
import { sensitivity } from './explanation.ts'
import type { HourlyForecast } from '../../forecast/domain/forecast'

export function csvForecast(input:Input,target:number,choice:Model):HourlyForecast {
  const sample=windowFor(input,target)
  const check=validate(sample)
  if(check.error) throw Error(check.error)
  const result=predict(features(sample),check.sequence,choice)
  if(!Number.isFinite(result.bytes)) throw Error('Invalid CSV forecast.')
  const effects=sensitivity(sample,result.bytes,s=>predict(features(s),validate(s).sequence,choice).bytes)
  return {
    institutionId:input.id,hourStart:new Date(target).toISOString(),previousBytes:check.previous![1]!,
    predictedBytes:result.bytes,observedBytes:NaN,xgbBytes:result.xgb,lstmBytes:result.lstm,
    fusionBytes:result.lstm===null?null:(result.xgb+result.lstm)/2,
    csvResult:{...result,sensitivity:effects},
  }
}
