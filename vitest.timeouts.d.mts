export function prePushRoom(ms: number): number;
export function testTimeouts(ceilings: { testTimeout: number; hookTimeout: number }): {
  testTimeout: number;
  hookTimeout: number;
};
