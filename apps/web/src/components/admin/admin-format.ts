/** How /admin writes money, shares and days: French figures, dollars as the gateway bills them. */
export const usd = (value: number) =>
  value.toLocaleString('fr-FR', { style: 'currency', currency: 'USD' });

export const percent = (share: number) => `${Math.round(share * 100)} %`;

export const shortDay = (day: string | Date) =>
  new Date(typeof day === 'string' ? `${day}T12:00:00Z` : day).toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'short',
  });

export const plural = (count: number, word: string) => `${count} ${word}${count > 1 ? 's' : ''}`;
