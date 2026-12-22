export function buildStaticFindingID(identity: string): string {
  return new Bun.CryptoHasher('sha256').update(`static\n${identity}`).digest('hex').slice(0, 16);
}
