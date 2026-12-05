import { hasDangerousPrototypeKeys } from '../../persistence/game-save-validator';
import { AIDecisionEngine } from '../engine/ai-decision-engine';
import {
  AISearchWorkerRequest,
  AISearchWorkerResponse
} from '../models/ai.models';

const workerEngine = new AIDecisionEngine();
let cancelledUpToRequestId = 0;

export function handleAISearchWorkerMessage(
  rawMessage: unknown
): AISearchWorkerResponse | null {
  if (!rawMessage || typeof rawMessage !== 'object' || Array.isArray(rawMessage)) {
    return null;
  }
  if (hasDangerousPrototypeKeys(rawMessage)) {
    return {
      type: 'DECISION_ERROR',
      requestId: -1,
      sessionId: 'invalid',
      turnId: -1,
      expectedRevision: -1,
      sessionEpoch: -1,
      errorMessage: 'DANGEROUS_WORKER_PAYLOAD_KEYS'
    };
  }

  const req = rawMessage as Partial<AISearchWorkerRequest>;
  if (typeof req.requestId !== 'number' || !Number.isSafeInteger(req.requestId)) {
    return null;
  }

  if (req.type === 'CANCEL_SEARCH') {
    cancelledUpToRequestId = Math.max(cancelledUpToRequestId, req.requestId);
    return null;
  }

  if (req.type !== 'COMPUTE_DECISION' || !req.context || typeof req.context !== 'object') {
    return {
      type: 'DECISION_ERROR',
      requestId: req.requestId,
      sessionId: 'unknown',
      turnId: -1,
      expectedRevision: -1,
      sessionEpoch: -1,
      errorMessage: 'INVALID_WORKER_REQUEST_FORMAT'
    };
  }

  const ctx = req.context;
  const decision = workerEngine.decide(ctx, () => req.requestId! <= cancelledUpToRequestId);
  return {
    type: 'DECISION_RESULT',
    requestId: req.requestId,
    sessionId: ctx.sessionId,
    turnId: ctx.turnId,
    expectedRevision: ctx.expectedRevision,
    sessionEpoch: ctx.sessionEpoch,
    decision
  };
}

export function resetWorkerCancellationState(): void {
  cancelledUpToRequestId = 0;
}

export function bindAISearchWorkerScope(scope: {
  postMessage: (message: unknown) => void;
  addEventListener: (type: string, listener: (event: MessageEvent) => void) => void;
}): void {
  scope.addEventListener('message', (event: MessageEvent) => {
    const response = handleAISearchWorkerMessage(event?.data);
    if (response) {
      scope.postMessage(response);
    }
  });
}
