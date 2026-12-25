// The types of setup-deploy.mjs, for its tests.
export interface Options {
  /** The web app's name on Azure App Service. */
  app: string
  /** Its resource group. */
  group: string
  /** The App Service plan to create it in. Needed only while the web app does not exist. */
  plan?: string
  /** The portal's address: https:// and a host name. */
  portal: string
  /** The repository on GitHub, as owner/name. */
  repo: string
  /** The app's slug, from 365.json. */
  slug: string
  /** Do only this half. */
  only?: 'azure' | 'github'
  /** Make the changes. Without it everything is only read. */
  apply: boolean
  /** Store the publish profile again although the secret is there. */
  newSecret: boolean
}

export interface Step {
  side: 'Azure' | 'GitHub'
  what: string
  /** `ok`: as it should be. `change`: would be changed. `done`: was changed. `skipped`: not looked at, with the reason. */
  state: 'ok' | 'change' | 'done' | 'skipped' | 'failed'
  note?: string
}

export interface Tools {
  /** Runs `az` or `gh` without a shell. `input` goes to its standard input. */
  run(command: 'az' | 'gh', args: string[], input?: string): { ok: boolean; out: string }
  /** Whether the address answers as the health check of the app with this slug. */
  healthy(url: string, slug: string): Promise<boolean>
}

export type Parsed = { ok: true; options: Omit<Options, 'repo' | 'slug'> & { repo?: string } } | { ok: false; error: string }

export function parseArgs(argv: string[]): Parsed
export function setup(options: Options, tools: Tools): Promise<Step[]>
export function report(options: Options, steps: Step[]): string
