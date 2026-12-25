/** Host-pushed state: a plain merge-patch reducer mirroring the original
 *  `update` message handler's per-field defaulting exactly. */

import { DEFAULT_COMMAND_SCREENING } from '../command-screening';
import type { KodoSettingsState } from './types';

export const initial: KodoSettingsState = {
  rules: [],
  stuckDetection: {
    active: 'local_only',
    scope: 'top_level_and_subagents',
    auto_unstuck_interactive: false,
  },
  notes: { delivery: 'on_demand' },
  housekeeperLlm: { selected: '', options: [] },
  defaultAgent: { selected: '', effective: '', agents: [] },
  commandScreening: DEFAULT_COMMAND_SCREENING,
  llamaCpp: { installedVersion: null, latestVersion: null, latestChecking: false, busy: false },
  dwarfStar: {
    installedCommit: null,
    pinnedCommit: null,
    upToDate: false,
    extraBuilds: [],
    allUpToDate: false,
    problem: '',
    checking: false,
    busy: false,
  },
  sessions: [],
  sessionRules: null,
  skills: { root: '', skills: [] },
  skillScan: null,
  skillInstall: null,
  hfSearch: null,
  agents: { root: '', agents: [], builtins: [], topBuiltins: [] },
  agentScan: null,
  agentInstall: null,
  agentCopyScan: null,
  agentCopy: null,
  agentReport: null,
  harborOptions: null,
  uiSettings: {
    showTimestamps: false, timezone: 'system', clockFormat: 'ymd_24h', enterSubmits: true, autoScroll: 'auto',
    showAllLocalLlmQuants: false, sessionsInTabs: true,
  },
  hfTokens: [],
  cloudRegistry: {},
  modelsByVendor: {},
  keysByVendor: {},
  metaContributorTier: false,
  openRouterCatalog: [],
  openRouterAutoMode: false,
  bedrockCatalog: [],
  bedrockRegion: 'us-east-1',
  bedrockProfile: '',
  bedrockProfiles: [],
  bedrockToken: { hasToken: false, expiresAt: 0, error: '' },
  awsSetup: { cliChecked: false, cliPath: '', profilesListed: false, remoteHost: '' },
  cloudUniform: {},
  localRegistry: [],
  llamaServerOverridePath: null,
  downloads: [],
  detectedVramGb: null,
  detectedRamGb: null,
  isMac: false,
  updatableNames: [],
  samplingSpecs: [],
  knobDefs: {},
  llamaArgCatalog: [],
};

export type Action = { type: 'patch'; data: Partial<KodoSettingsState> };

export function reducer(state: KodoSettingsState, action: Action): KodoSettingsState {
  if (action.type !== 'patch') {
    return state;
  }
  const data = action.data;
  const next = { ...state };
  if (Array.isArray(data.rules)) {
    next.rules = data.rules;
  }
  if (data.stuckDetection && typeof data.stuckDetection === 'object') {
    next.stuckDetection = data.stuckDetection;
  }
  if (data.notes && typeof data.notes === 'object') {
    next.notes = data.notes;
  }
  if (data.defaultAgent && typeof data.defaultAgent === 'object') {
    next.defaultAgent = data.defaultAgent;
  }
  if (data.commandScreening && typeof data.commandScreening === 'object') {
    next.commandScreening = data.commandScreening;
  }
  if (data.housekeeperLlm && typeof data.housekeeperLlm === 'object') {
    next.housekeeperLlm = data.housekeeperLlm;
  }
  if (data.llamaCpp && typeof data.llamaCpp === 'object') {
    next.llamaCpp = data.llamaCpp;
  }
  if (data.dwarfStar && typeof data.dwarfStar === 'object') {
    next.dwarfStar = data.dwarfStar;
  }
  if (data.uiSettings && typeof data.uiSettings === 'object') {
    next.uiSettings = data.uiSettings;
  }
  if (Array.isArray(data.sessions)) {
    next.sessions = data.sessions;
  }
  if (data.sessionRules === null || (data.sessionRules && typeof data.sessionRules === 'object')) {
    next.sessionRules = data.sessionRules;
  }
  if (data.skills && typeof data.skills === 'object') {
    next.skills = data.skills;
  }
  if (data.skillScan === null || (data.skillScan && typeof data.skillScan === 'object')) {
    next.skillScan = data.skillScan;
  }
  if (data.skillInstall === null || (data.skillInstall && typeof data.skillInstall === 'object')) {
    next.skillInstall = data.skillInstall;
  }
  if (data.hfSearch === null || (data.hfSearch && typeof data.hfSearch === 'object')) {
    next.hfSearch = data.hfSearch;
  }
  if (data.agents && typeof data.agents === 'object') {
    next.agents = data.agents;
  }
  if (data.agentScan === null || (data.agentScan && typeof data.agentScan === 'object')) {
    next.agentScan = data.agentScan;
  }
  if (data.agentInstall === null || (data.agentInstall && typeof data.agentInstall === 'object')) {
    next.agentInstall = data.agentInstall;
  }
  if (data.agentCopyScan === null || (data.agentCopyScan && typeof data.agentCopyScan === 'object')) {
    next.agentCopyScan = data.agentCopyScan;
  }
  if (data.agentCopy === null || (data.agentCopy && typeof data.agentCopy === 'object')) {
    next.agentCopy = data.agentCopy;
  }
  if (data.agentReport === null || (data.agentReport && typeof data.agentReport === 'object')) {
    next.agentReport = data.agentReport;
  }
  if (data.harborOptions === null || (data.harborOptions && typeof data.harborOptions === 'object')) {
    next.harborOptions = data.harborOptions;
  }
  if (Array.isArray(data.hfTokens)) {
    next.hfTokens = data.hfTokens;
  }
  if (data.cloudRegistry && typeof data.cloudRegistry === 'object') {
    next.cloudRegistry = data.cloudRegistry;
  }
  if (data.modelsByVendor && typeof data.modelsByVendor === 'object') {
    next.modelsByVendor = data.modelsByVendor;
  }
  if (data.keysByVendor && typeof data.keysByVendor === 'object') {
    next.keysByVendor = data.keysByVendor;
  }
  if (typeof data.metaContributorTier === 'boolean') {
    next.metaContributorTier = data.metaContributorTier;
  }
  if (Array.isArray(data.openRouterCatalog)) {
    next.openRouterCatalog = data.openRouterCatalog;
  }
  if (typeof data.openRouterAutoMode === 'boolean') {
    next.openRouterAutoMode = data.openRouterAutoMode;
  }
  if (Array.isArray(data.bedrockCatalog)) {
    next.bedrockCatalog = data.bedrockCatalog;
  }
  if (typeof data.bedrockRegion === 'string') {
    next.bedrockRegion = data.bedrockRegion;
  }
  if (typeof data.bedrockProfile === 'string') {
    next.bedrockProfile = data.bedrockProfile;
  }
  if (Array.isArray(data.bedrockProfiles)) {
    next.bedrockProfiles = data.bedrockProfiles;
  }
  if (data.bedrockToken && typeof data.bedrockToken === 'object') {
    next.bedrockToken = data.bedrockToken;
  }
  if (data.awsSetup && typeof data.awsSetup === 'object') {
    next.awsSetup = data.awsSetup;
  }
  if (data.cloudUniform && typeof data.cloudUniform === 'object') {
    next.cloudUniform = data.cloudUniform;
  }
  next.localRegistry = data.localRegistry || state.localRegistry;
  next.llamaServerOverridePath = data.llamaServerOverridePath !== undefined
    ? data.llamaServerOverridePath : state.llamaServerOverridePath;
  next.downloads = data.downloads || [];
  next.detectedVramGb = data.detectedVramGb !== undefined ? data.detectedVramGb : state.detectedVramGb;
  next.detectedRamGb = data.detectedRamGb !== undefined ? data.detectedRamGb : state.detectedRamGb;
  next.isMac = Boolean(data.isMac);
  next.updatableNames = data.updatableNames !== undefined ? data.updatableNames : state.updatableNames;
  next.samplingSpecs = data.samplingSpecs !== undefined ? data.samplingSpecs : state.samplingSpecs;
  next.knobDefs = data.knobDefs !== undefined ? data.knobDefs : state.knobDefs;
  next.llamaArgCatalog = data.llamaArgCatalog !== undefined ? data.llamaArgCatalog : state.llamaArgCatalog;
  return next;
}
