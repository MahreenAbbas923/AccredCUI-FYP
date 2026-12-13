import bcrypt from "bcryptjs";
import { randomInt } from "node:crypto";
import { BCRYPT_ROUNDS } from "../config/security.js";

const CHARACTER_SETS = ["ABCDEFGHJKLMNPQRSTUVWXYZ", "abcdefghijkmnopqrstuvwxyz", "23456789", "!@#$%&*?"];
const TEMPORARY_PASSWORD_LENGTH = 14;
const UNKNOWN_USER_HASH = bcrypt.hashSync("unknown-user-placeholder", BCRYPT_ROUNDS);

export function hashPassword(password) {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

export async function verifyPassword(password, passwordHash) {
  if (!passwordHash) {
    await bcrypt.compare(password, UNKNOWN_USER_HASH);
    return false;
  }
  return bcrypt.compare(password, passwordHash);
}

function pick(characters) {
  return characters[randomInt(characters.length)];
}

export function generateTemporaryPassword() {
  const allCharacters = CHARACTER_SETS.join("");
  const characters = CHARACTER_SETS.map(pick);
  while (characters.length < TEMPORARY_PASSWORD_LENGTH) {
    characters.push(pick(allCharacters));
  }
  for (let index = characters.length - 1; index > 0; index -= 1) {
    const swapIndex = randomInt(index + 1);
    [characters[index], characters[swapIndex]] = [characters[swapIndex], characters[index]];
  }
  return characters.join("");
}
