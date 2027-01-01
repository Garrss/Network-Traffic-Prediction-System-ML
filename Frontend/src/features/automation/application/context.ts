import type { Session } from '../domain/session'
import type { HourlyForecast } from '../../forecast/domain/forecast'

export function sessionModel(session:Session,row?:HourlyForecast) {
  const result=row??session.history.at(-1)
  if(result?.csvResult) return result.csvResult.model
  if(session.source.xgbOnly) return 'XGBoost'
  return result?.lstmBytes===null?'XGBoost Fallback':'Fusion 50/50'
}

export function sessionSource(session:Session) {
  return session.source.csv?'Local CSV Replay':session.source.saved?'Saved CESNET replay':'CESNET API replay'
}

export function playgroundLink(session:Session,row:HourlyForecast) {
  const target=Date.parse(row.hourStart)
  if(session.source.csv) return '#prediction-playground?replay&target='+target
  const params=new URLSearchParams({institution:session.institution,target:String(target),model:sessionModel(session,row)})
  return '#prediction-playground?'+params
}
