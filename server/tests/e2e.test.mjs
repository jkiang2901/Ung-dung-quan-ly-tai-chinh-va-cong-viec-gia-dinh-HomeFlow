import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const serverDir = path.resolve(__dirname, '..');

dotenv.config({ path: path.resolve(serverDir, '.env') });
process.env.JWT_SECRET = process.env.JWT_SECRET || 'homeflow_e2e_test_secret';
process.env.JWT_EXPIRES_IN = '1d';

const tmpSqlitePath = path.join(os.tmpdir(), `homeflow_e2e_${Date.now()}.sqlite`);
process.env.SQLITE_DB_PATH = tmpSqlitePath;

const [{ errorHandler }, { default: authRoutes }, { default: accountRoutes }, { default: categoryRoutes }, { default: transactionRoutes }, { default: householdRoutes }, { default: taskRoutes }, { default: debtRoutes }, { default: planRoutes }, { sqliteFallbackRouter: sqliteRouter }, { seedDefaultCategories }, { getSqliteDb }, { HouseholdInvitation }] =
  await Promise.all([
    import('../src/middleware/errorHandler.js'),
    import('../src/routes/auth.js'),
    import('../src/routes/accounts.js'),
    import('../src/routes/categories.js'),
    import('../src/routes/transactions.js'),
    import('../src/routes/households.js'),
    import('../src/routes/tasks.js'),
    import('../src/routes/debts.js'),
    import('../src/routes/plans.js'),
    import('../src/db/sqliteRouter.js'),
    import('../src/utils/seedDefaultCategories.js'),
    import('../src/db/sqlite.js'),
    import('../src/models/HouseholdInvitation.js'),
  ]);

const MONGO_PORT = Number(process.env.E2E_MONGO_PORT || 5097);
const SQLITE_PORT = Number(process.env.E2E_SQLITE_PORT || 5098);
const TEST_MONGO_URI = process.env.E2E_MONGODB_URI || 'mongodb://127.0.0.1:27017/homeflow_e2e_test';

async function apiReq(baseUrl, endpoint, { method = 'GET', token = null, body = null } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${endpoint}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

async function runSuite(mode, baseUrl, expireInviteFn) {
  let passed = 0;
  const runCase = async (name, fn) => {
    await fn();
    passed += 1;
    console.log(`  ✅ [${mode}] ${name}`);
  };

  const suffix = `${mode}_${Date.now()}`;
  const emailA = `owner_a_${suffix}@test.local`;
  const emailB = `member_b_${suffix}@test.local`;
  const emailC = `other_c_${suffix}@test.local`;
  const password = 'Password123!';

  let tokenA = '';
  let tokenB = '';
  let tokenC = '';
  let householdAId = '';
  let householdCId = '';
  let walletAId = '';
  let walletBId = '';
  let fundAId = '';

  await runCase('Register A, B, C & initial household isolation', async () => {
    const regA = await apiReq(baseUrl, '/auth/register', {
      method: 'POST',
      body: { email: emailA, password, display_name: 'Chu Ho A' },
    });
    assert.equal(regA.status, 201, regA.data?.message);
    tokenA = regA.data.token;

    const regB = await apiReq(baseUrl, '/auth/register', {
      method: 'POST',
      body: { email: emailB, password, display_name: 'Thanh Vien B' },
    });
    assert.equal(regB.status, 201, regB.data?.message);
    tokenB = regB.data.token;

    const regC = await apiReq(baseUrl, '/auth/register', {
      method: 'POST',
      body: { email: emailC, password, display_name: 'Nguoi Ngoai C' },
    });
    assert.equal(regC.status, 201, regC.data?.message);
    tokenC = regC.data.token;

    const hhA = await apiReq(baseUrl, '/households', { token: tokenA });
    assert.equal(hhA.status, 200);
    assert.ok(hhA.data.data.length >= 1);
    householdAId = hhA.data.data[0].id;

    const hhC = await apiReq(baseUrl, '/households', { token: tokenC });
    householdCId = hhC.data.data[0].id;
  });

  await runCase('Create Wallet A (1,000,000đ) & Wallet B (0đ) and transfer 200,000đ -> A=800k, B=200k', async () => {
    const resWA = await apiReq(baseUrl, '/accounts', {
      method: 'POST',
      token: tokenA,
      body: { name: 'Vi A', type: 'bank', initial_balance: 1000000 },
    });
    assert.equal(resWA.status, 201);
    walletAId = resWA.data.data.id;

    const resWB = await apiReq(baseUrl, '/accounts', {
      method: 'POST',
      token: tokenA,
      body: { name: 'Vi B', type: 'cash', initial_balance: 0 },
    });
    assert.equal(resWB.status, 201);
    walletBId = resWB.data.data.id;

    const txReqId = `req_transfer_200k_${suffix}`;
    const trRes = await apiReq(baseUrl, '/transactions/transfer', {
      method: 'POST',
      token: tokenA,
      body: {
        from_account_id: walletAId,
        to_account_id: walletBId,
        amount: 200000,
        note: 'Chuyen A sang B',
        client_request_id: txReqId,
      },
    });
    assert.equal(trRes.status, 201, trRes.data?.message);
    assert.equal(trRes.data.balances.from_balance, 800000);
    assert.equal(trRes.data.balances.to_balance, 200000);

    // Timeout/retry replay with same client_request_id MUST NOT duplicate
    const replayRes = await apiReq(baseUrl, '/transactions/transfer', {
      method: 'POST',
      token: tokenA,
      body: {
        from_account_id: walletAId,
        to_account_id: walletBId,
        amount: 200000,
        note: 'Chuyen A sang B',
        client_request_id: txReqId,
      },
    });
    assert.equal(replayRes.status, 200);
    assert.equal(replayRes.data.deduplicated, true);

    const conflict = await apiReq(baseUrl, '/transactions/transfer', {
      method: 'POST', token: tokenA,
      body: { from_account_id: walletAId, to_account_id: walletBId, amount: 1, client_request_id: txReqId },
    });
    assert.equal(conflict.status, 409, 'A different transfer cannot reuse the same request ID');

    const listAcc = await apiReq(baseUrl, '/accounts', { token: tokenA });
    const wA = listAcc.data.data.find((a) => a.id === walletAId);
    const wB = listAcc.data.data.find((a) => a.id === walletBId);
    assert.equal(wA.balance, 800000);
    assert.equal(wB.balance, 200000);

    // Internal transfer MUST NOT count as income or expense in statistics
    const statsRes = await apiReq(baseUrl, '/transactions/statistics', { token: tokenA });
    assert.equal(statsRes.status, 200);
    assert.equal(statsRes.data.data.summary.total_income, 0);
    assert.equal(statsRes.data.data.summary.total_expense, 0);
  });

  await runCase('Concurrent duplicate transfer (client_request_id) & overdraft rejection', async () => {
    const raceReqId = `req_race_${suffix}`;
    const [r1, r2, r3] = await Promise.all([
      apiReq(baseUrl, '/transactions/transfer', {
        method: 'POST',
        token: tokenA,
        body: { from_account_id: walletAId, to_account_id: walletBId, amount: 50000, client_request_id: raceReqId },
      }),
      apiReq(baseUrl, '/transactions/transfer', {
        method: 'POST',
        token: tokenA,
        body: { from_account_id: walletAId, to_account_id: walletBId, amount: 50000, client_request_id: raceReqId },
      }),
      apiReq(baseUrl, '/transactions/transfer', {
        method: 'POST',
        token: tokenA,
        body: { from_account_id: walletAId, to_account_id: walletBId, amount: 50000, client_request_id: raceReqId },
      }),
    ]);
    assert.ok([200, 201].includes(r1.status) && [200, 201].includes(r2.status) && [200, 201].includes(r3.status));

    const overRes = await apiReq(baseUrl, '/transactions/transfer', {
      method: 'POST',
      token: tokenA,
      body: { from_account_id: walletAId, to_account_id: walletBId, amount: 900000, client_request_id: `req_over_${suffix}` },
    });
    assert.equal(overRes.status, 400);

    const listAcc = await apiReq(baseUrl, '/accounts', { token: tokenA });
    const wA = listAcc.data.data.find((a) => a.id === walletAId);
    const wB = listAcc.data.data.find((a) => a.id === walletBId);
    assert.equal(wA.balance, 750000);
    assert.equal(wB.balance, 250000);
  });

  await runCase('Concurrent transfers cannot spend the same balance twice', async () => {
    const wallet = await apiReq(baseUrl, '/accounts', {
      method: 'POST', token: tokenA,
      body: { name: 'Race test', type: 'cash', initial_balance: 100000 },
    });
    assert.equal(wallet.status, 201);
    const source = wallet.data.data.id;
    const results = await Promise.all([1, 2].map(n => apiReq(baseUrl, '/transactions/transfer', {
      method: 'POST', token: tokenA,
      body: { from_account_id: source, to_account_id: walletBId, amount: 80000,
        client_request_id: `parallel_${suffix}_${n}` },
    })));
    assert.deepEqual(results.map(r => r.status).sort(), [201, 400]);
    const accounts = (await apiReq(baseUrl, '/accounts', { token: tokenA })).data.data;
    assert.equal(accounts.find(a => a.id === source).balance, 20000);
    assert.equal(accounts.find(a => a.id === walletBId).balance, 330000);
  });

  await runCase('Debts: create, pay, idempotent pay, overpay block, delete & wallet sync', async () => {
    const createDebt = await apiReq(baseUrl, '/debts', {
      method: 'POST',
      token: tokenA,
      body: {
        type: 'lend',
        person_name: 'Anh Hung',
        amount: 300000,
        wallet_id: walletAId,
        affect_wallet: true,
        note: 'Cho vay test',
      },
    });
    assert.equal(createDebt.status, 201, createDebt.data?.message);
    const debtId = createDebt.data.data.id;

    // Wallet A reduced from 750,000 -> 450,000
    let accs = await apiReq(baseUrl, '/accounts', { token: tokenA });
    assert.equal(accs.data.data.find((a) => a.id === walletAId).balance, 450000);

    const payReqId = `req_pay_${suffix}`;
    const pay1 = await apiReq(baseUrl, `/debts/${debtId}/pay`, {
      method: 'POST',
      token: tokenA,
      body: { amount: 100000, wallet_id: walletAId, affect_wallet: true, note: 'Tra dot 1', client_request_id: payReqId },
    });
    assert.equal(pay1.status, 200);
    assert.equal(pay1.data.data.paid_amount, 100000);
    assert.equal(pay1.data.data.remaining_amount, 200000);

    // Replay same pay client_request_id -> no duplicate credit
    const payReplay = await apiReq(baseUrl, `/debts/${debtId}/pay`, {
      method: 'POST',
      token: tokenA,
      body: { amount: 100000, wallet_id: walletAId, affect_wallet: true, note: 'Tra dot 1', client_request_id: payReqId },
    });
    assert.equal(payReplay.status, 200);
    assert.equal(payReplay.data.deduplicated, true);

    accs = await apiReq(baseUrl, '/accounts', { token: tokenA });
    assert.equal(accs.data.data.find((a) => a.id === walletAId).balance, 550000);

    // Overpay 250,000 when remaining is 200,000 -> MUST 400
    const overPay = await apiReq(baseUrl, `/debts/${debtId}/pay`, {
      method: 'POST',
      token: tokenA,
      body: { amount: 250000, wallet_id: walletAId, affect_wallet: true, client_request_id: `req_overpay_${suffix}` },
    });
    assert.equal(overPay.status, 400);

    const delDebt = await apiReq(baseUrl, `/debts/${debtId}`, { method: 'DELETE', token: tokenA });
    assert.equal(delDebt.status, 200);
    const listDebts = await apiReq(baseUrl, '/debts', { token: tokenA });
    assert.equal(listDebts.data.data.some((d) => d.id === debtId), false);
  });

  await runCase('Category budget limit persistence across requests', async () => {
    const putBudget = await apiReq(baseUrl, '/categories/budget', {
      method: 'PUT',
      token: tokenA,
      body: { category: 'Ăn uống', limit: 4500000 },
    });
    assert.equal(putBudget.status, 200, putBudget.data?.message);
    assert.equal(putBudget.data.data.monthly_budget, 4500000);

    const catsRes = await apiReq(baseUrl, '/categories', { token: tokenA });
    assert.equal(catsRes.status, 200);
    const savedCat = catsRes.data.data.find((c) => c.name === 'Ăn uống');
    assert.ok(savedCat && savedCat.monthly_budget === 4500000);
  });

  await runCase('Multi-invitation: email + link token + reject + wrong user + expired + re-invite + accept', async () => {
    // Self invite -> 400
    const selfInv = await apiReq(baseUrl, `/households/${householdAId}/invitations`, {
      method: 'POST',
      token: tokenA,
      body: { invited_email: emailA, role: 'member' },
    });
    assert.equal(selfInv.status, 400);

    // A invites B by email
    const invEmailRes = await apiReq(baseUrl, `/households/${householdAId}/invitations`, {
      method: 'POST',
      token: tokenA,
      body: { invited_email: emailB, role: 'member' },
    });
    assert.equal(invEmailRes.status, 201, invEmailRes.data?.message);
    const emailInvId = invEmailRes.data.data.id;

    // Duplicate email invite -> 409
    const dupInv = await apiReq(baseUrl, `/households/${householdAId}/invitations`, {
      method: 'POST',
      token: tokenA,
      body: { invited_email: emailB, role: 'member' },
    });
    assert.equal(dupInv.status, 409);

    // C creates shareable link invite for H2
    const invLinkRes = await apiReq(baseUrl, `/households/${householdCId}/invitations`, {
      method: 'POST',
      token: tokenC,
      body: { role: 'member' },
    });
    assert.equal(invLinkRes.status, 201);
    const linkToken = invLinkRes.data.invite_token;

    // B sees BOTH H1 email invite AND can inspect H2 link token
    const bPending = await apiReq(baseUrl, '/households/invitations/mine', { token: tokenB });
    assert.equal(bPending.status, 200);
    assert.equal(bPending.data.data.length, 1);
    assert.equal(bPending.data.data[0].invitation_id, emailInvId);

    const linkInfoBefore = await apiReq(baseUrl, `/households/invitations/${linkToken}/info`);
    assert.equal(linkInfoBefore.status, 200);

    // Wrong user C trying to reject or accept B's email invite -> 403
    const wrongReject = await apiReq(baseUrl, '/households/invitations/reject', {
      method: 'POST',
      token: tokenC,
      body: { invitation_id: emailInvId },
    });
    assert.equal(wrongReject.status, 403);

    // B rejects H1 email invite -> H1 becomes 'rejected', H2 link token remains valid
    const bReject = await apiReq(baseUrl, '/households/invitations/reject', {
      method: 'POST',
      token: tokenB,
      body: { invitation_id: emailInvId },
    });
    assert.equal(bReject.status, 200);

    const aInvList = await apiReq(baseUrl, `/households/${householdAId}/invitations`, { token: tokenA });
    const rejectedRow = aInvList.data.data.find((i) => i.id === emailInvId);
    assert.equal(rejectedRow.status, 'rejected');

    const linkInfoAfter = await apiReq(baseUrl, `/households/invitations/${linkToken}/info`);
    assert.equal(linkInfoAfter.status, 200);

    // Test expired invitation handling
    const invExpRes = await apiReq(baseUrl, `/households/${householdAId}/invitations`, {
      method: 'POST',
      token: tokenA,
      body: { invited_email: `exp_${suffix}@test.local`, role: 'member' },
    });
    assert.equal(invExpRes.status, 201);
    await expireInviteFn(invExpRes.data.data.id);
    const expCheck = await apiReq(baseUrl, `/households/invitations/${invExpRes.data.invite_token}/info`);
    assert.equal(expCheck.status, 410);

    // A re-invites B and B accepts
    const reInv = await apiReq(baseUrl, `/households/${householdAId}/invitations`, {
      method: 'POST',
      token: tokenA,
      body: { invited_email: emailB, role: 'member' },
    });
    assert.equal(reInv.status, 201);

    const bAccept = await apiReq(baseUrl, '/households/invitations/accept', {
      method: 'POST',
      token: tokenB,
      body: { invitation_id: reInv.data.data.id },
    });
    assert.equal(bAccept.status, 200, bAccept.data?.message);

    // Accepting again must fail with terminal error
    const bDupAccept = await apiReq(baseUrl, '/households/invitations/accept', {
      method: 'POST',
      token: tokenB,
      body: { invitation_id: reInv.data.data.id },
    });
    assert.ok([400, 404, 409, 410].includes(bDupAccept.status));

    // A and B both see each other in members list
    const membersA = await apiReq(baseUrl, `/households/${householdAId}/members`, { token: tokenA });
    const membersB = await apiReq(baseUrl, `/households/${householdAId}/members`, { token: tokenB });
    assert.equal(membersA.data.data.length, 2);
    assert.equal(membersB.data.data.length, 2);
  });

  await runCase('Shared Family Fund sync: A deposits 500k -> B sees 500k & history -> B spends 100k -> both see 400k + re-login', async () => {
    // Give Wallet A +200k so Wallet A has 750,000đ to deposit 500k
    const incRes = await apiReq(baseUrl, '/transactions', {
      method: 'POST',
      token: tokenA,
      body: { account_id: walletAId, amount: 200000, type: 'income', category: 'Lương', note: 'Nap them', client_request_id: `req_inc_${suffix}` },
    });
    assert.equal(incRes.status, 201);

    const accsA = await apiReq(baseUrl, '/accounts', { token: tokenA });
    let fundAcc = accsA.data.data.find((a) => a.household_id === householdAId);
    if (!fundAcc) {
      const createFund = await apiReq(baseUrl, '/accounts', {
        method: 'POST',
        token: tokenA,
        body: { name: 'Quỹ gia đình chung', type: 'bank', initial_balance: 0, household_id: householdAId },
      });
      assert.equal(createFund.status, 201);
      fundAcc = createFund.data.data;
    }
    fundAId = fundAcc.id;

    // A deposits 500,000đ into shared fund
    const depRes = await apiReq(baseUrl, '/transactions/transfer', {
      method: 'POST',
      token: tokenA,
      body: {
        from_account_id: walletAId,
        to_account_id: fundAId,
        amount: 500000,
        note: 'A nap quy 500k',
        client_request_id: `req_dep500_${suffix}`,
      },
    });
    assert.equal(depRes.status, 201, depRes.data?.message);
    assert.equal(depRes.data.balances.to_balance, 500000);

    // B checks shared fund balance & transactions (personal wallet of A MUST NOT be visible to B)
    const accsB = await apiReq(baseUrl, '/accounts', { token: tokenB });
    const fundForB = accsB.data.data.find((a) => a.id === fundAId);
    assert.ok(fundForB, 'Member B must see shared family fund');
    assert.equal(fundForB.balance, 500000);
    assert.equal(accsB.data.data.some((a) => a.id === walletAId), false, 'Personal wallet A must stay private');

    const txB = await apiReq(baseUrl, '/transactions?limit=50', { token: tokenB });
    assert.ok(txB.data.data.some((t) => t.note && t.note.includes('A nap quy 500k') && t.user_name === 'Chu Ho A'));

    // B spends 100,000đ from shared fund
    const bSpend = await apiReq(baseUrl, '/transactions', {
      method: 'POST',
      token: tokenB,
      body: {
        account_id: fundAId,
        amount: 100000,
        type: 'expense',
        category: 'Mua sắm',
        note: 'B chi tieu quy 100k',
        client_request_id: `req_bspend_${suffix}`,
      },
    });
    assert.equal(bSpend.status, 201, bSpend.data?.message);
    assert.equal(bSpend.data.balance, 400000);

    // Re-login both A and B and verify persistence
    const loginA = await apiReq(baseUrl, '/auth/login', {
      method: 'POST',
      body: { email: emailA, password },
    });
    const loginB = await apiReq(baseUrl, '/auth/login', {
      method: 'POST',
      body: { email: emailB, password },
    });
    assert.equal(loginA.status, 200);
    assert.equal(loginB.status, 200);

    const accsA2 = await apiReq(baseUrl, '/accounts', { token: loginA.data.token });
    const accsB2 = await apiReq(baseUrl, '/accounts', { token: loginB.data.token });
    assert.equal(accsA2.data.data.find((a) => a.id === fundAId).balance, 400000);
    assert.equal(accsB2.data.data.find((a) => a.id === fundAId).balance, 400000);

    const txA2 = await apiReq(baseUrl, '/transactions?limit=50', { token: loginA.data.token });
    assert.ok(txA2.data.data.some((t) => t.note === 'B chi tieu quy 100k' && t.user_name === 'Thanh Vien B'));
  });

  return passed;
}

async function main() {
  let totalPassed = 0;

  // 1. Test SQLite backend on isolated temp database
  console.log('\n🧪 Running E2E suite on SQLite backend...');
  const sqliteApp = express();
  sqliteApp.use(cors());
  sqliteApp.use(express.json());
  sqliteApp.use('/api', sqliteRouter);
  sqliteApp.use(errorHandler);

  const sqliteServer = sqliteApp.listen(SQLITE_PORT);
  try {
    totalPassed += await runSuite('SQLite', `http://127.0.0.1:${SQLITE_PORT}/api`, async (invId) => {
      const db = getSqliteDb();
      db.prepare(`UPDATE household_invitations SET expires_at = ? WHERE id = ?`).run(
        new Date(Date.now() - 60_000).toISOString(),
        invId
      );
    });
  } finally {
    sqliteServer.close();
    try {
      const db = getSqliteDb();
      db.close();
    } catch {}
    for (const f of [tmpSqlitePath, `${tmpSqlitePath}-wal`, `${tmpSqlitePath}-shm`]) {
      if (fs.existsSync(f)) {
        try { fs.unlinkSync(f); } catch {}
      }
    }
  }

  // 2. Test MongoDB backend on isolated test database
  console.log('\n🧪 Running E2E suite on MongoDB backend...');
  await mongoose.connect(TEST_MONGO_URI, { dbName: 'homeflow_e2e_' + randomUUID() });
  await Promise.all(Object.values(mongoose.models).map(model => model.init()));
  await seedDefaultCategories();

  const mongoApp = express();
  mongoApp.use(cors());
  mongoApp.use(express.json());
  mongoApp.use('/api/auth', authRoutes);
  mongoApp.use('/api/accounts', accountRoutes);
  mongoApp.use('/api/categories', categoryRoutes);
  mongoApp.use('/api/transactions', transactionRoutes);
  mongoApp.use('/api/households', householdRoutes);
  mongoApp.use('/api/tasks', taskRoutes);
  mongoApp.use('/api/debts', debtRoutes);
  mongoApp.use('/api/plans', planRoutes);
  mongoApp.use(errorHandler);

  const mongoServer = mongoApp.listen(MONGO_PORT);
  try {
    totalPassed += await runSuite('MongoDB', `http://127.0.0.1:${MONGO_PORT}/api`, async (invId) => {
      const result = await HouseholdInvitation.updateOne({ id: invId }, {
        $set: { expires_at: new Date(Date.now() - 60_000) },
      });
      assert.equal(result.matchedCount, 1, 'Expected one invitation to expire');
    });
  } finally {
    mongoServer.close();
    try {
      await mongoose.connection.dropDatabase();
    } finally {
      await mongoose.disconnect();
    }
  }

  console.log(`\n🎉 ALL E2E TESTS PASSED (${totalPassed} test groups across SQLite & MongoDB)!`);
}

main().catch((err) => {
  console.error('\n❌ E2E test suite failed:', err);
  process.exit(1);
});
