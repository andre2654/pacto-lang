// Auto-discovery shim (SPEC §9): `pacto verify examples/order-bot/contract.md`
// looks for `<contract>.props.mjs` next to the contract when --props is
// omitted. The actual translation lives in ./props.mjs — audit it there;
// regenerate with: pacto translate examples/order-bot/contract.md.
export { invariants, stageChecks } from './props.mjs';
