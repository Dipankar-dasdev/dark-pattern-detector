import type { DetectionRule } from '../../shared/types';
import { confirmshamingRule } from './confirmshaming';
import { urgencyPressureRule } from './urgency-pressure';

export const activeRules: readonly DetectionRule[] = [
  confirmshamingRule,
  urgencyPressureRule,
];
