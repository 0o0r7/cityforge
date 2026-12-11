import { rollDice, seedCommitment } from './dice.js';

/** Verify that the revealed seed matches its commitment and every logged roll. */
export async function verifyDiceLog(seed, commitment, log) {
  if (typeof seed !== 'string' || typeof commitment !== 'string' || !Array.isArray(log)) {
    return { valid: false, commitmentMatches: false, sequenceMatches: false, rollCount: 0 };
  }
  const commitmentMatches = await seedCommitment(seed) === commitment;
  const rolls = log.filter((entry) => entry?.type === 'roll');
  let sequenceMatches = true;
  for (let index = 0; index < rolls.length; index += 1) {
    const expected = await rollDice(seed, index);
    const actual = rolls[index]?.dice;
    if (!Array.isArray(actual) || expected[0] !== actual[0] || expected[1] !== actual[1]) {
      sequenceMatches = false;
      break;
    }
  }
  return { valid: commitmentMatches && sequenceMatches, commitmentMatches, sequenceMatches, rollCount: rolls.length };
}
