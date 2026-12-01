import { describe, it, expect } from 'vitest';
import { isSkillEnabled, enabledSelfAuthoredNames } from '../skillToggleGate';

const builtin = (name: string) => ({
    name,
    filePath: `data/skills/${name}/SKILL.md`,
    source: 'builtin',
});

describe('skillToggleGate', () => {
    it('treats an untouched user skill as on', () => {
        expect(isSkillEnabled(undefined, { name: 'mine', source: 'user' })).toBe(true);
        expect(isSkillEnabled({}, { name: 'mine', filePath: 'data/skills/mine/SKILL.md', source: 'user' })).toBe(true);
    });

    it('treats an untouched bundled skill as off', () => {
        for (const name of ['sandbox-environment', 'vault-health-batch', 'vault-operator-guide']) {
            expect(isSkillEnabled({}, builtin(name))).toBe(false);
            expect(isSkillEnabled(undefined, builtin(name))).toBe(false);
        }
    });

    it('turns a bundled skill on only through an explicit true', () => {
        expect(isSkillEnabled({ 'vault-operator-guide': true }, builtin('vault-operator-guide'))).toBe(true);
        // Legacy: older versions keyed the switch by the folder path.
        expect(
            isSkillEnabled({ 'data/skills/vault-operator-guide/SKILL.md': true }, builtin('vault-operator-guide')),
        ).toBe(true);
        // A `false` under any key still wins over an explicit true elsewhere.
        expect(
            isSkillEnabled(
                { 'vault-operator-guide': true, 'data/skills/vault-operator-guide/SKILL.md': false },
                builtin('vault-operator-guide'),
            ),
        ).toBe(false);
    });

    it("keeps a user's own skill on even when it shares a bundled name", () => {
        expect(isSkillEnabled({}, { name: 'sandbox-environment', source: 'user' })).toBe(true);
    });

    it('filters the prompt directory through the same predicate', () => {
        const skills = [
            { name: 'vault-operator-guide', source: 'builtin' },
            { name: 'mine', source: 'user' },
        ];
        expect(enabledSelfAuthoredNames({}, skills)).toEqual(new Set(['mine']));
        expect(enabledSelfAuthoredNames(undefined, [{ name: 'mine', source: 'user' }])).toBeUndefined();
        expect(enabledSelfAuthoredNames({ 'vault-operator-guide': true }, skills)).toBeUndefined();
    });
});
