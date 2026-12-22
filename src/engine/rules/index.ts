import type { DetectionRule } from '../../shared/types';
import { confirmshamingRule } from './confirmshaming';
import { hiddenCostsRule } from './hidden-costs';
import { preselectedAddonsRule } from './preselected-addons';
import { urgencyPressureRule } from './urgency-pressure';

export const activeRules: readonly DetectionRule[] = [
  confirmshamingRule,
  urgencyPressureRule,
  hiddenCostsRule,
  preselectedAddonsRule,
];
