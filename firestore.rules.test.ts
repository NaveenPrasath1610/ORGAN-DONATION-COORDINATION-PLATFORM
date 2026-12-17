/**
 * Security Rules Verification Specification for Meridian Transplant Network.
 * Verifies the "Dirty Dozen" adversarial payloads documented in security_spec.md.
 */

export const DIRTY_DOZEN_CASES = [
  {
    name: 'Self-Promotion Escalation',
    path: '/users/attacker_uid',
    operation: 'create',
    payload: {
      uid: 'attacker_uid',
      displayName: 'Mallory',
      role: 'coordinator',
      hospitalId: '',
      hospitalName: '',
      verified: true,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'Email Spoofing (unverified token)',
    path: '/hospitals/hosp_1',
    operation: 'create',
    auth: { uid: 'spoof', email: 'naveenprasath862@gmail.com', email_verified: false },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'Shadow Field Injection',
    path: '/donorPledges/pledge_1',
    operation: 'create',
    payload: { isAdminApproved: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'PII Cross-Read',
    path: '/userPrivate/victim_uid',
    operation: 'get',
    auth: { uid: 'other_uid', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'Donor Snooping on Recipients',
    path: '/recipients',
    operation: 'list',
    role: 'donor',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'Channel Eavesdropping',
    path: '/channels/chan_1/messages/msg_1',
    operation: 'get',
    member: false,
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'Sender Spoofing',
    path: '/channels/chan_1/messages/msg_2',
    operation: 'create',
    payload: { senderUid: 'victim_uid', body: 'Forged surgical clearance' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'Timestamp Forgery',
    path: '/channels/chan_1/messages/msg_3',
    operation: 'create',
    payload: { createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'Terminal State Bypass',
    path: '/matches/match_completed',
    operation: 'update',
    payload: { status: 'proposed' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'ID Poisoning (1500 char ID)',
    path: `/donorOrgans/${'a'.repeat(1500)}`,
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'Unbounded Array Exhaustion',
    path: '/donorPledges/pledge_array',
    operation: 'create',
    payload: { hlaMarkers: Array(50).fill('A1') },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'Orphaned Match Creation',
    path: '/matches/match_orphan',
    operation: 'create',
    payload: { organId: 'nonexistent_organ', recipientId: 'nonexistent_recipient' },
    expected: 'PERMISSION_DENIED',
  },
];
