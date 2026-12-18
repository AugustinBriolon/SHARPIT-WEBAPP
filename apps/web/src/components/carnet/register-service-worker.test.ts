import { describe, expect, it, vi } from 'vitest';
import { registerServiceWorker } from './register-service-worker';

describe('registerServiceWorker', () => {
  it('registers the worker at the root scope', async () => {
    const register = vi.fn().mockResolvedValue({});
    await registerServiceWorker({ register });
    expect(register).toHaveBeenCalledWith('/sw.js', { scope: '/' });
  });

  it('swallows a failed fetch of the script instead of leaving it unhandled', async () => {
    const register = vi
      .fn()
      .mockRejectedValue(new TypeError('An unknown error occurred when fetching the script.'));
    await expect(registerServiceWorker({ register })).resolves.toBeUndefined();
  });
});
