import type { Config } from './api';

/** The Settings forms that save to /config. */
export type SettingsForm = 'domain' | 'defaults' | 'metadata';

/** What each form saves: the only fields its reply may change on screen. */
export const formFields = {
  domain: ['baseUrl', 'baseUrlSource'],
  defaults: ['slugLength', 'textSlugLength', 'fileSlugLength', 'excludeConfusable', 'maxFileSize'],
  metadata: ['fetchMeta', 'metaMode', 'metaProxy', 'metaProxyConfigured'],
} as const satisfies Record<SettingsForm, readonly (keyof Config)[]>;

/** Where the saved values come from (an environment lock, a setting or the default). */
const formSources = {
  domain: [],
  defaults: ['slugLength', 'textSlugLength', 'fileSlugLength', 'excludeConfusable', 'maxFileSize'],
  metadata: ['metaMode', 'metaProxy'],
} as const satisfies Record<SettingsForm, readonly (keyof Config['configSources'])[]>;

function copy<K extends keyof Config>(to: Config, from: Config, key: K) {
  to[key] = from[key];
}

/**
 * A save replies with the whole config as the server saw it then. Only the
 * form's own fields are taken from it: a slower reply to another form must
 * not put back values that a newer save has changed since.
 */
export function mergeSaved(current: Config | null, saved: Config, form: SettingsForm): Config {
  if (!current) return saved;
  const next = { ...current, configSources: { ...current.configSources } };
  for (const key of formFields[form]) copy(next, saved, key);
  for (const key of formSources[form]) next.configSources[key] = saved.configSources[key];
  return next;
}

/** One save of a form, from request to reply. */
export interface ConfigSave {
  /** False once a newer save of the same form has begun. */
  readonly current: boolean;
  /**
   * The config on screen with this save's fields from the reply; null when a
   * newer save superseded it. Read `current` once the reply is in, since
   * other forms may have saved while it was on its way.
   */
  merge(current: Config | null, saved: Config): Config | null;
}

/**
 * Saves of one form take effect in the order they were made: a reply that
 * arrives after a newer save of that form began is dropped. Forms do not
 * hold each other up, since each takes only its own fields.
 */
export class ConfigSaves {
  private latest: Record<SettingsForm, number> = { domain: 0, defaults: 0, metadata: 0 };

  begin(form: SettingsForm): ConfigSave {
    const latest = this.latest;
    const ticket = ++latest[form];
    return {
      get current() {
        return latest[form] === ticket;
      },
      merge: (current, saved) => (latest[form] === ticket ? mergeSaved(current, saved, form) : null),
    };
  }
}

/** Shared by every Settings form, so a reply to a page that was left still yields to a newer save. */
export const configSaves = new ConfigSaves();
