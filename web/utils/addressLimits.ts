export const MAX_SAVED_ADDRESSES = 3;

export function addressLimitMessage() {
  return `You can save up to ${MAX_SAVED_ADDRESSES} delivery addresses. Remove an existing address to add another.`;
}
