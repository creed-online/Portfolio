import type { PaperContent } from '../types.ts'

/*
 * Sources:
 *   [R] owner's resume (spok1 entry, 2026)
 *   [GH] README of github.com/creed-online/spok1 (fetched 2026-12-05)
 * Left out: the README's "self-improving brain" details (belief confidence scores, skill
 * lifecycle, eval gate, prompt evolution) beyond one line, and its "design phase" status line,
 * which predates the code described on the resume.
 */
export const spok1: PaperContent = {
  id: 'spok1',
  tagline: 'an always-on agent OS',
  kicker: 'Case study · agent systems',
  // [R] always-on manager, dispatches sub-agent teams from a phone; [GH] guardrails in code, not prompts
  claim: 'An always-on agent OS you can run from your phone, where anything risky waits for your yes.',
  author: 'V. K. Saxena — design and build · open source · 2026',
  figure: 'the spok1 repository',
  // [R] manager on a zero-inbound Azure VM; plans, audits usage, dispatches sub-agent teams from
  // Discord or any laptop; one shared memory (Mem0). [GH] runs on the unmodified claude binary.
  abstract:
    'spok1 keeps a Claude Code manager running on a zero-inbound Azure VM. From a phone (Discord) or any laptop, you hand it a request; it plans the work, audits how much Claude usage the plan will cost, and sends teams of sub-agents to do it. Every machine shares one memory, kept in Mem0, that improves as it goes.',
  // [GH] "Anything risky needs your approval: guardrails enforced in code, not prompts."
  problem:
    'An agent that can run shell commands, query databases and call APIs on its own needs limits. Limits written into a prompt are only a request; spok1 puts them in code that runs before every tool call.',
  method: {
    // [R] plans, audits usage, dispatches; [R] guard hook classifies calls; Discord approval cards;
    // hash-chained audit log
    intro:
      'A request comes in from Discord or a laptop. The manager plans it and checks the plan against the usage budget, then dispatches sub-agents. Every tool call a sub-agent makes passes through the guard hook first; risky ones stop for an approval card on Discord, and everything lands in a hash-chained audit log.',
    steps: [
      { label: 'Request · Discord or laptop' },
      { label: 'Manager plans' },
      { label: 'Usage audit' },
      { label: 'Sub-agents dispatched' },
      { label: 'Guard hook · T0–T3', guard: true },
      { label: 'Approval card', guard: true },
      { label: 'Hash-chained audit log' },
    ],
    caption: 'Fig. B — pipeline. Infrared marks the checks a model can’t talk its way past: one in code, one by a person.',
  },
  guardrails: {
    heading: 'Guardrails',
    // [R] stdlib-only hook; Bash, PowerShell, SQL, HTTP; tiers T0–T3; Discord approval cards;
    // hash-chained audit log; 258 guard test cases, 19 ms p95. [GH] least-privilege credentials.
    body: 'The guard is a stdlib-only Python hook. It reads each Bash, PowerShell, SQL or HTTP call and sorts it into a risk tier from T0 to T3. Low tiers run; higher ones send an approval card to Discord and wait. Each decision goes into an audit log where every entry is hash-chained to the one before, so the record can’t be quietly edited. The hook is covered by 258 test cases and adds 19 ms at p95.',
  },
  results: [
    { value: '258', label: 'guard test cases' },
    { value: '19 ms', label: 'guard latency, p95' },
    { value: '391', label: 'runtime tests' },
    { value: 'T0–T3', label: 'risk tiers' },
  ],
  // [R] agentd: asyncio runtime with scheduler, watchers, usage governor, dead-man switch; 391 tests;
  // CI on Linux and Windows.
  notes: [
    'agentd, the runtime underneath, is plain asyncio: a scheduler, watchers, a usage governor and a dead-man switch. It has 391 tests, and CI runs them on Linux and Windows.',
  ],
  // [R] stack line
  stack: ['Python 3.12', 'Claude Code (sub-agents, hooks, MCP)', 'asyncio', 'SQLite', 'Mem0', 'Discord API', 'Azure VM', 'Tailscale', 'systemd', 'pytest'],
  facts: [
    '[R] 258 guard test cases, 19 ms p95',
    '[R] risk tiers T0–T3',
    '[R] agentd: 391 tests; CI on Linux and Windows',
  ],
  sources: ['Owner resume (spok1, 2026)', 'https://github.com/creed-online/spok1 (README)'],
}
