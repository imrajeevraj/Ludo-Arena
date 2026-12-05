import { isExpertStrategyRegistered, registerExpertStrategy } from './core/ai/engine/ai-decision-engine';

export async function loadExperimentalStrategy(): Promise<void> {
  if (isExpertStrategyRegistered()) return;
  const { ExpertStrategy } = await import('./core/ai/strategies/expert.strategy');
  registerExpertStrategy(new ExpertStrategy());
}
