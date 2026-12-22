// The first finding with an ID keeps it, and each later one gets an ID from its place.
export function buildPlacedID(id: string, place: number): string {
  if (place === 1) {
    return id;
  }

  return new Bun.CryptoHasher('sha256').update(`${id}\n${place}`).digest('hex').slice(0, 16);
}
