export const SYSTEM = '11111111111111111111111111111111';
export const TOKEN = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
export const LOADER = 'BPFLoaderUpgradeab1e11111111111111111111111';
export const context = { slot: '9007199254740993', commitment: 'confirmed', cluster: 'offline-fixture' };
export function account(extra = {}) { return { pubkey: SYSTEM, owner: SYSTEM, executable: false, lamports: '18446744073709551615', base64data: '', context: { ...context }, ...extra }; }
export function accountRecord(extra = {}) { const { context: ignored, ...record } = account(extra); return record; }
export function legacy(extra = {}) { return { context: { ...context }, transaction: { version: 'legacy',
  message: { accountKeys: [SYSTEM, TOKEN], header: { numRequiredSignatures: 1, numReadonlySignedAccounts: 0, numReadonlyUnsignedAccounts: 1 },
    instructions: [{ programIdIndex: 1, accounts: [0], data: '' }] }, ...extra } }; }
export function idl(extra = {}) { return { idl: { version: '0.1.0', name: 'example', instructions: [{ name: 'initialize', accounts: [{ name: 'payer', isMut: true, isSigner: true }], args: [] }], ...extra } }; }
