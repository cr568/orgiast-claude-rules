import { detectClaims, detectUnexecutedPlans } from './action-claim.mjs';
import { parseEvidenceTags, verifyClaim } from './action-evidence.mjs';

export async function checkActionClaims(text, { at, deps } = {}) {
  const tags = parseEvidenceTags(text);
  const findings = [];
  for (const claim of detectClaims(text).claims) {
    const verification = await verifyClaim(claim, { at, tags, context: text, deps });
    if (verification.status !== 'VERIFIED') findings.push({ kind: 'UNBACKED_CLAIM', claim, verification, hard: claim.inDraft || verification.status === 'MISSING', recordOnly: !claim.inDraft && verification.status === 'UNKNOWN' });
  }
  for (const plan of detectUnexecutedPlans(text)) findings.push({ kind: 'PLAN_UNEXECUTED', plan, hard: true, recordOnly: false });
  return findings;
}
