/** Returns a deterministic, evenly distributed preview without copying every item. */
export function samplePreviewItems<T>(items: readonly T[], maximumItems: number): readonly T[] {
  if (!Number.isSafeInteger(maximumItems) || maximumItems < 0) {
    throw new RangeError("Preview item budget must be a non-negative safe integer");
  }
  if (items.length <= maximumItems) return items;
  if (maximumItems === 0) return [];
  if (maximumItems === 1) return [items[0]];
  const sampled = new Array<T>(maximumItems);
  const lastIndex = items.length - 1;
  const lastSample = maximumItems - 1;
  for (let index = 0; index < maximumItems; index += 1) {
    sampled[index] = items[Math.floor((index * lastIndex) / lastSample)];
  }
  return sampled;
}

/** Samples a logical concatenation without materializing the complete flattened collection. */
export function samplePreviewCollections<T>(
  collections: readonly (readonly T[])[],
  maximumItems: number,
): readonly T[] {
  if (!Number.isSafeInteger(maximumItems) || maximumItems < 0) {
    throw new RangeError("Preview item budget must be a non-negative safe integer");
  }
  const totalItems = collections.reduce((total, collection) => total + collection.length, 0);
  if (totalItems === 0 || maximumItems === 0) return [];
  if (collections.length === 1) return samplePreviewItems(collections[0], maximumItems);

  const targetCount = Math.min(totalItems, maximumItems);
  const sampled = new Array<T>(targetCount);
  const lastItem = totalItems - 1;
  const lastSample = Math.max(1, targetCount - 1);
  let collectionIndex = 0;
  let collectionStart = 0;
  for (let index = 0; index < targetCount; index += 1) {
    const target = targetCount === 1 ? 0 : Math.floor((index * lastItem) / lastSample);
    while (
      collectionIndex < collections.length - 1 &&
      target >= collectionStart + collections[collectionIndex].length
    ) {
      collectionStart += collections[collectionIndex].length;
      collectionIndex += 1;
    }
    sampled[index] = collections[collectionIndex][target - collectionStart];
  }
  return sampled;
}
