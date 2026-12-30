import type { Input, Model } from '../application/input'
import type { Prediction } from '../application/run'
import { explainsPrediction } from '../application/explanation'

export async function inferHistorical(input: Input, model: Model, signal: AbortSignal): Promise<Prediction> {
  const response = await fetch((import.meta.env.VITE_API_BASE_URL ?? '/api/v1') + '/inference/historical', {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id_institution: Number(input.id), target: new Date(input.target).toISOString(), model, explain: true }),
  })
  if (!response.ok) throw Error(response.status === 503
    ? 'Inference service unavailable. Check the backend models and history cache.'
    : 'Unable to run inference. Review the institution, target and model.')
  const result = await response.json()
  if (result.institutionId !== input.id || Date.parse(result.hourStart) !== input.target
    || !['Fusion 50/50', 'XGBoost Fallback', 'LSTM ensemble', 'XGBoost'].includes(result.model)
    || (model !== 'Auto' && model !== result.model)
    || (result.lstmBytes === null && ['LSTM ensemble', 'Fusion 50/50'].includes(result.model))
    || !Number.isFinite(result.predictedBytes) || !Number.isFinite(result.xgbBytes)
    || (result.lstmBytes !== null && !Number.isFinite(result.lstmBytes))) {
    throw Error('Invalid inference response.')
  }
  if (!explainsPrediction(result.explanation, result.previousBytes, result.predictedBytes, result.model)) {
    throw Error('Invalid prediction explanation. The effects could not be verified against the forecast.')
  }
  return { explanation: result.explanation, model: result.model, bytes: result.predictedBytes, xgb: result.xgbBytes, lstm: result.lstmBytes }
}
