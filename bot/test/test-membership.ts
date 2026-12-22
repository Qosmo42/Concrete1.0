const TEST_CEO_ID = '100000000000000001';
const TEST_GRANTED_ADMIN_ID = '100000000000000002';
const TEST_USER_ID = '100000000000000003';
const TEST_LIFETIME_USER_ID = '100000000000000004';

process.env.BOT_TOKEN = process.env.BOT_TOKEN || 'test-token';
process.env.CLIENT_ID = process.env.CLIENT_ID || 'test-client-id';
process.env.ADMIN_IDS = process.env.ADMIN_IDS || TEST_CEO_ID;

let passed = 0;
let failed = 0;

function assert(condition: boolean, testName: string): void {
    if (condition) {
        console.log(`[PASS] ${testName}`);
        passed++;
    } else {
        console.error(`[FAIL] ${testName}`);
        failed++;
    }
}

async function runTests(): Promise<void> {
    const { MembershipService } = await import('../membership/membershipService.js');
    const { MembershipRepository } = await import('../membership/membershipRepository.js');
    const { validateSettingsPermissions } = await import('../membership/permissionService.js');
    const { checkMemberships } = await import('../membership/membershipScheduler.js');
    const { getDefaultSettings } = await import('../commands/protect.js');
    const { ADMIN_IDS } = await import('../config.js');

    const ceoId = [...ADMIN_IDS][0] || TEST_CEO_ID;

    console.log('AegisVM Membership System Test Suite\n');

    MembershipRepository.deleteMembership(TEST_USER_ID);
    MembershipRepository.deleteMembership(TEST_LIFETIME_USER_ID);
    MembershipRepository.deleteMembership(TEST_GRANTED_ADMIN_ID);

    const sentDms: { userId: string; title?: string }[] = [];
    const mockClient = {
        users: {
            fetch: async (id: string) => ({
                id,
                tag: `User_${id}#0001`,
                bot: false,
                send: async (payload: any) => {
                    const embed = payload.embeds?.[0];
                    sentDms.push({ userId: id, title: embed?.data?.author?.name ?? embed?.data?.title });
                    return true;
                },
            }),
        },
    } as any;

    const ceoMembership = MembershipService.getMembership(ceoId);
    assert(ceoMembership.membershipType === 'ADMIN', 'CEO automatically has ADMIN plan');
    assert(ceoMembership.isLifetime === true, 'CEO plan is permanent');
    assert(ceoMembership.expiresAt === null, 'CEO expiresAt is null');
    assert(MembershipService.isCeo(ceoId) === true, 'isCeo returns true for CEO');
    assert(MembershipService.hasAdminAccess(ceoId) === true, 'CEO hasAdminAccess is true');

    const grantedAdmin = MembershipService.grantMembership(ceoId, TEST_GRANTED_ADMIN_ID, 'ADMIN', 'LIFETIME');
    assert(grantedAdmin.membershipType === 'ADMIN', 'CEO can grant ADMIN to user');
    assert(MembershipService.hasAdminAccess(TEST_GRANTED_ADMIN_ID) === true, 'Panel ADMIN hasAdminAccess is true');
    assert(MembershipService.isCeo(TEST_GRANTED_ADMIN_ID) === false, 'Panel ADMIN isCeo is false');

    let cancelBlocked = false;
    try {
        MembershipService.cancelMembership(TEST_GRANTED_ADMIN_ID, ceoId);
    } catch {
        cancelBlocked = true;
    }
    assert(cancelBlocked === true, 'Panel ADMIN cannot revoke CEO');

    MembershipService.cancelMembership(ceoId, TEST_GRANTED_ADMIN_ID);
    const afterCancel = MembershipService.getMembership(TEST_GRANTED_ADMIN_ID);
    assert(afterCancel.membershipType === 'FREE', 'CEO can revoke ADMIN (downgrade to FREE)');
    assert(MembershipService.hasAdminAccess(TEST_GRANTED_ADMIN_ID) === false, 'Revoked ADMIN hasAdminAccess is false');

    const freeUser = MembershipService.getMembership(TEST_USER_ID);
    assert(freeUser.membershipType === 'FREE', 'Default membership is FREE');

    const freeOptions = getDefaultSettings('FREE');
    assert(freeOptions.vmArchitecture === 'none', 'Default VM for FREE is none');
    assert(freeOptions.encodeStrings === false, 'String encryption is off for FREE');
    assert(freeOptions.scrambleControlFlow === false, 'Control flow is off for FREE');

    assert(validateSettingsPermissions(freeOptions, 'FREE').valid === true, 'FREE default settings are valid');
    assert(validateSettingsPermissions({ ...freeOptions, vmArchitecture: 'stack' }, 'FREE').valid === false, 'Stack VM is blocked for FREE');
    assert(validateSettingsPermissions({ ...freeOptions, encodeStrings: true }, 'FREE').valid === false, 'String encryption is blocked for FREE');

    let freeGrantBlocked = false;
    try {
        MembershipService.grantMembership(ceoId, TEST_USER_ID, 'FREE', 30);
    } catch {
        freeGrantBlocked = true;
    }
    assert(freeGrantBlocked === true, 'FREE tier cannot be granted via grantMembership');

    const grantedPro = MembershipService.grantMembership(ceoId, TEST_USER_ID, 'PRO', 30);
    assert(grantedPro.membershipType === 'PRO', 'Membership granted as PRO');
    assert(!grantedPro.isLifetime, '30-day membership is not lifetime');
    assert(grantedPro.expiresAt !== null, 'Expiration date is assigned');

    const proOptions = getDefaultSettings('PRO');
    assert(proOptions.vmArchitecture === 'stack', 'Default VM for PRO is stack');
    assert(proOptions.encodeStrings === true, 'String encryption is enabled for PRO');
    assert(validateSettingsPermissions({ ...proOptions, nestingLayers: 2, antiTamper: true }, 'PRO').valid === true, 'PRO 2 layers and anti-tamper are valid');

    const customDaysPro = MembershipService.grantMembership(ceoId, TEST_USER_ID, 'PRO', 45);
    const customExpMs = new Date(customDaysPro.expiresAt!).getTime() - Date.now();
    const customDaysCalculated = Math.round(customExpMs / (1000 * 60 * 60 * 24));
    assert(customDaysCalculated === 45, 'Custom duration (45 days) is correctly calculated');

    assert(validateSettingsPermissions({ ...proOptions, vmArchitecture: 'register' }, 'PRO').valid === false, 'Register VM is rejected for PRO');
    assert(validateSettingsPermissions({ ...proOptions, nestingLayers: 3 }, 'PRO').valid === false, '3-layer nesting is rejected for PRO');

    sentDms.length = 0;
    const now = Date.now();
    grantedPro.expiresAt = new Date(now + 2.5 * 24 * 60 * 60 * 1000).toISOString();
    MembershipRepository.saveMembership(grantedPro);

    await checkMemberships(mockClient);
    assert(sentDms.length === 1, '3-day reminder DM is sent');
    assert(sentDms[0]?.title?.includes('Reminder') === true, '3-day DM title includes Reminder');
    assert(MembershipRepository.getMembership(TEST_USER_ID)?.notificationState.notified3Days === true, 'notified3Days is true');

    sentDms.length = 0;
    await checkMemberships(mockClient);
    assert(sentDms.length === 0, 'Duplicate 3-day DM is not sent');

    sentDms.length = 0;
    const currentPro = MembershipRepository.getMembership(TEST_USER_ID)!;
    currentPro.expiresAt = new Date(now + 0.5 * 24 * 60 * 60 * 1000).toISOString();
    MembershipRepository.saveMembership(currentPro);

    await checkMemberships(mockClient);
    assert(sentDms.length === 1, '1-day warning DM is sent');
    assert(sentDms[0]?.title?.includes('Warning') === true, '1-day DM title includes Warning');
    assert(MembershipRepository.getMembership(TEST_USER_ID)?.notificationState.notified1Day === true, 'notified1Day is true');

    sentDms.length = 0;
    const expiringPro = MembershipRepository.getMembership(TEST_USER_ID)!;
    expiringPro.expiresAt = new Date(now - 3600 * 1000).toISOString();
    MembershipRepository.saveMembership(expiringPro);

    await checkMemberships(mockClient);
    assert(sentDms.length === 1, 'Expired DM is sent on expiration');
    assert(sentDms[0]?.title?.includes('Expired') === true, 'Expired DM title includes Expired');
    assert(MembershipRepository.getMembership(TEST_USER_ID)?.membershipType === 'FREE', 'Membership downgrades to FREE');

    const liveAfterExpire = MembershipService.getMembership(TEST_USER_ID);
    assert(liveAfterExpire.membershipType === 'FREE', 'Live check returns FREE after expiration');
    assert(validateSettingsPermissions({ ...proOptions, vmArchitecture: 'stack' }, liveAfterExpire.membershipType).valid === false, 'Expired user Stack VM request is rejected');

    sentDms.length = 0;
    const lifetimePrem = MembershipService.grantMembership(ceoId, TEST_LIFETIME_USER_ID, 'PREMIUM', 'LIFETIME');
    assert(lifetimePrem.isLifetime === true, 'Lifetime flag is true');
    assert(lifetimePrem.expiresAt === null, 'expiresAt is null for lifetime');

    await checkMemberships(mockClient);
    assert(sentDms.length === 0, 'No notification is sent for lifetime membership');
    assert(validateSettingsPermissions({ ...proOptions, vmArchitecture: 'register', nestingLayers: 3, antiTamper: true, antiDebug: true, opaquePredicates: true }, 'PREMIUM').valid === true, 'PREMIUM can use Register VM and 3 layers');

    assert(MembershipService.hasAdminAccess(ceoId) === true, 'CEO hasAdminAccess is true');
    assert(MembershipService.hasAdminAccess(TEST_USER_ID) === false, 'Regular user hasAdminAccess is false');
    assert(ADMIN_IDS.has(ceoId) === true, 'CEO is in ADMIN_IDS list');
    assert(ADMIN_IDS.has(TEST_USER_ID) === false, 'Regular user is not in ADMIN_IDS list');

    MembershipRepository.deleteMembership(TEST_USER_ID);
    MembershipRepository.deleteMembership(TEST_LIFETIME_USER_ID);
    MembershipRepository.deleteMembership(TEST_GRANTED_ADMIN_ID);
    MembershipRepository.deleteMembership(ceoId);

    console.log(`\nTest Results: ${passed} Passed, ${failed} Failed`);
    process.exit(failed > 0 ? 1 : 0);
}

runTests().catch(err => {
    console.error('Test execution error:', err);
    process.exit(1);
});
