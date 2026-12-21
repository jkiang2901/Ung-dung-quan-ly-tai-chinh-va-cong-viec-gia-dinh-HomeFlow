import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import { sqliteFallbackRouter } from '../src/db/sqliteRouter.js';
import { errorHandler } from '../src/middleware/errorHandler.js';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = randomUUID();

for (const mongo of [false, true]) {
  test(mongo ? 'MongoDB wallet invariants' : 'SQLite wallet invariants',
    { skip: mongo && !process.env.HOMEFLOW_TEST_RS_PORT }, async t => {
      const app = express();
      app.use(express.json());
      if (mongo) {
        // Only a local disposable replica set. Never use the application URI.
        const port = Number(process.env.HOMEFLOW_TEST_RS_PORT);
        await mongoose.connect('mongodb://127.0.0.1:' + port + '/qa_' + randomUUID(), {
          replicaSet: 'homeflowQA', serverSelectionTimeoutMS: 10000,
        });
        t.after(() => mongoose.disconnect());
        for (const path of ['auth', 'accounts', 'transactions', 'debts']) {
          app.use('/' + path, (await import('../src/routes/' + path + '.js')).default);
        }
        await Promise.all(Object.values(mongoose.models).map(model => model.init()));
      } else app.use(sqliteFallbackRouter);
      app.use(errorHandler);
      const server = app.listen(0, '127.0.0.1');
      await new Promise(resolve => server.once('listening', resolve));
      t.after(() => server.close());
      let token;
      async function api(path, body, status = 201, method = 'POST') {
        const response = await fetch('http://127.0.0.1:' + server.address().port + '/' + path, {
          method, body: JSON.stringify(body),
          headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        });
        const result = await response.json();
        if (status) assert.equal(response.status, status, path + ' ' + result.message);
        return { ...result, status: response.status };
      }
      token = (await api('auth/register', {
        email: 'wallet@example.com', display_name: 'Wallet QA', password: randomUUID(),
      })).token;
      const wallet = async (name, initial_balance) =>
        (await api('accounts', { name, type: 'cash', initial_balance })).data.id;
      const x = await wallet('A', 100);
      const y = await wallet('B', 0);
      const balance = async id => (await api('accounts/' + id, undefined, 200, 'GET')).data.balance;
      const expense = (amount, status, account_id = x) =>
        api('transactions', { account_id, amount, type: 'expense' }, status);
      const transfer = (amount, fee, status) =>
        api('transactions/transfer', { from_account_id: x, to_account_id: y, amount, fee }, status);

      await expense(101, 400);
      await transfer(101, 0, 400);
      await transfer(100, 1, 400);
      await transfer(1, -1, 400);
      assert.equal(await balance(x), 100);
      assert.equal(await balance(y), 0);
      const concurrent = await Promise.all([expense(70, null), expense(70, null)]);
      assert.deepEqual(concurrent.map(r => r.status).sort(), [201, 400]);
      assert.equal(await balance(x), 30);
      await api('accounts/' + x, { initial_balance: 50 }, 400, 'PUT');
      if (mongo) {
        const id = concurrent.find(r => r.success).data.id;
        await api('transactions/' + id, { amount: 101 }, 400, 'PUT');
        await api('transactions/' + id, { account_id: y }, 400, 'PUT');
        await api('debts', { wallet_id: x, type: 'lend', amount: 31,
          person_name: 'QA', affect_wallet: true }, 400);
        assert.equal((await api('debts', undefined, 200, 'GET')).data.length, 0);
      }
      await transfer(29, 1, 201);
      assert.equal(await balance(x), 0);
      assert.equal(await balance(y), 29);
      await expense(29, 201, y);
      const leg = (await api('accounts/' + y, undefined, 200, 'GET')).data.recent_transactions.find(tx => tx.transfer_id);
      await api('transactions/' + leg.id, undefined, 400, 'DELETE');
      assert.equal(await balance(x), 0);
      assert.equal(await balance(y), 0);
      const income = await api('transactions', { account_id: x, amount: 50, type: 'income' });
      await expense(50, 201);
      await api('transactions/' + income.data.id, undefined, 400, 'DELETE');
      assert.equal(await balance(x), 0);

      const legacy = await wallet('Legacy', 0);
      if (mongo) {
        await mongoose.model('Account').collection.updateOne({ id: legacy }, { $set: { initial_balance: -50 } });
      } else {
        const { getSqliteDb } = await import('../src/db/sqlite.js');
        getSqliteDb().prepare('UPDATE accounts SET initial_balance = -50 WHERE id = ?').run(legacy);
      }
      await api('transactions', { account_id: legacy, type: 'income', amount: 20 });
      await expense(1, 400, legacy);
      assert.equal(await balance(legacy), -30);
      await api('transactions', { account_id: legacy, type: 'income', amount: 30 });
      assert.equal(await balance(legacy), 0);
    });
}
