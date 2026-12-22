import type { DetectionRule } from '../../shared/types';
import { baitAndSwitchRule } from './bait-and-switch';
import { confirmshamingRule } from './confirmshaming';
import { forcedContinuityRule } from './forced-continuity';
import { hiddenCostsRule } from './hidden-costs';
import { hiddenInformationRule } from './hidden-information';
import { preselectedAddonsRule } from './preselected-addons';
import { urgencyPressureRule } from './urgency-pressure';

export const activeRules: readonly DetectionRule[] = [
  confirmshamingRule,
  urgencyPressureRule,
  hiddenCostsRule,
  preselectedAddonsRule,
  forcedContinuityRule,
  baitAndSwitchRule,
  hiddenInformationRule,
];
