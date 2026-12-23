/** Pure no-gap rule shared by the placement component and its unit tests. */
export function shouldShowAdSlot(mayRequestAds: boolean, afterItems: number, minItems: number): boolean {
  return mayRequestAds && afterItems >= minItems;
}
