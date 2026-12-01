/**
 * skillToggleGate -- one answer to "is this skill switched on?".
 *
 * AUDIT 2026-07-26 M-17. The Skills tab writes a per-skill switch into
 * `settings.manualSkillToggles`, keyed by
 * `globalPath ?? selfAuthored.filePath ?? name`. Three prompt builders read
 * that map (main.buildSkillDirectoryForMode, AgentSidebarView.buildSkillDirectory,
 * AgentRuntimeContext.buildSkillDirectory) but each of them filtered ONLY the
 * SkillsManager list by `s.path` and then appended
 * `selfLoader.getMetadataSummary()` unfiltered. A self-authored skill was keyed
 * by its filePath, never by `s.path`, so switching it off changed the dot in the
 * settings table and nothing else: the skill stayed in <available_skills>.
 *
 * Worse, the switch was never a gate at all. Even for user skills it only
 * removed the advertisement; `invoke_skill` and `read_skill` resolve by name
 * against the loader, so a model that remembered the name from an earlier turn
 * (or read it out of a note) could still run a skill the user had switched off.
 * A control that looks like a switch has to actually cut the wire.
 *
 * Hence one module, used by the directory builders AND by the two tools that
 * resolve a skill by name. Pure and dependency-free so all five paths can be
 * tested against the same predicate.
 *
 * Bundled skills ship switched off. Everything the plugin materializes into
 * `<agent-folder>/data/skills/` (`source: builtin`, legacy `bundled`) is
 * installed but inactive until the user flips it on in Settings > Skills.
 * Two reasons: the SKILLS directory is injected into every run, so an
 * always-on builtin set costs tokens on every message even when the session
 * never needs it; and `invoke_skill` is reachable on the model's own
 * initiative, so keeping the default surface small makes the first use of a
 * skill a deliberate decision instead of an emergent one. The switch is
 * per-skill (keyed by name), so the guide can be on while the sandbox
 * reference stays off.
 */

/** The candidate keys under which a skill may be switched, in tab precedence. */
export interface SkillToggleIdentity {
    /** Path from the SkillsManager listing, when the skill has one. */
    globalPath?: string;
    /** Path to SKILL.md for a self-authored skill. */
    filePath?: string;
    /** Fallback key when a skill has neither path. */
    name: string;
    /**
     * Provenance tier from SelfAuthoredSkillLoader (`builtin`, `bundled`,
     * `user`, `agent`, `registry`, a plugin-id, ...). Required for the
     * default-off rule: a user's own skill that happens to share a bundled
     * skill's name must keep the user default (on), and a bundle skill must
     * not become "on" just because a caller forgot to pass it.
     */
    source: string;
}

/**
 * Tiers that ship switched off. `builtin` is what BuiltinSkillMaterializer
 * stamps; `bundled` survives only on installs whose materialization hash did
 * not change, so both must be honoured or an old vault would keep the old
 * default.
 */
const DEFAULT_OFF_TIERS: ReadonlySet<string> = new Set(['builtin', 'bundled']);

/**
 * True unless the user switched this skill off -- or, for a bundled skill,
 * until the user switched it on.
 *
 * Absent key means on for everything else: the map only ever holds explicit
 * decisions, so a newly discovered user skill is not silently disabled.
 * SkillsTab reads through this function for the dot in the table, so the
 * switch the user sees and the gate the agent runs through cannot disagree.
 *
 * All three candidate keys are consulted rather than just the one the tab would
 * have written, because which key wins depends on data the caller does not
 * always have (a self-authored skill that also appears in the SkillsManager
 * listing is keyed by globalPath there, by filePath here). Checking every key
 * fails closed: any one of them switched off disables the skill.
 */
export function isSkillEnabled(
    toggles: Record<string, boolean> | undefined,
    identity: SkillToggleIdentity,
): boolean {
    const map = toggles ?? {};
    for (const key of [identity.globalPath, identity.filePath, identity.name]) {
        if (key !== undefined && map[key] === false) return false;
    }
    // Bundled default: absence of a decision is off, not on. Only an explicit
    // `true` turns the skill on. Both key shapes count, because the tab wrote
    // the folder path until the name became the canonical key, and a user who
    // switched a bundled skill back on in an older version said yes under the
    // path -- silently reverting that to "off" would be a broken promise. A
    // missing or `false` entry leaves it off.
    if (DEFAULT_OFF_TIERS.has(identity.source)) {
        if (map[identity.name] === true) return true;
        if (identity.globalPath !== undefined && map[identity.globalPath] === true) return true;
        if (identity.filePath !== undefined && map[identity.filePath] === true) return true;
        return false;
    }
    return true;
}

/**
 * Names of the self-authored skills that are switched on, for
 * `getMetadataSummary(allowedNames)`.
 *
 * Returns undefined when nothing is switched off, which keeps the existing
 * "no filter" fast path. With bundled skills shipped off the filtered case is
 * the normal one on a fresh install, so the fast path mostly serves vaults
 * that switched the bundled skills on.
 */
export function enabledSelfAuthoredNames(
    toggles: Record<string, boolean> | undefined,
    skills: ReadonlyArray<{ name: string; filePath?: string; source: string }>,
): ReadonlySet<string> | undefined {
    const allowed = new Set<string>();
    let anyDisabled = false;
    for (const s of skills) {
        if (isSkillEnabled(toggles, { filePath: s.filePath, name: s.name, source: s.source })) {
            allowed.add(s.name);
        } else {
            anyDisabled = true;
        }
    }
    return anyDisabled ? allowed : undefined;
}
