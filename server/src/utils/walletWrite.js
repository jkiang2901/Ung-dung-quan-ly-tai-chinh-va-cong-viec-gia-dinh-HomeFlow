import mongoose from 'mongoose';
import { Account } from '../models/Account.js';
import { Transaction } from '../models/Transaction.js';

// Propagate the transaction session to every Mongoose operation in the callback.
mongoose.set('transactionAsyncLocalStorage', true);

// Helper: Tính số dư động của ví dựa trên giao dịch
export const getAccountBalance = async (accountId) => {
  const account = await Account.findOne({ id: accountId });
  if (!account) return 0;

  const transactions = await Transaction.aggregate([
    { $match: { account_id: accountId } },
    {
      $group: {
        _id: '$type',
        total: { $sum: '$amount' },
      },
    },
  ]);

  let incomeTotal = 0;
  let expenseTotal = 0;

  for (const item of transactions) {
    if (item._id === 'income') incomeTotal = item.total;
    if (item._id === 'expense') expenseTotal = item.total;
  }

  return (account.initial_balance || 0) + incomeTotal - expenseTotal;
};

export class WalletError extends Error {}

// Legacy overdrafts can be repaid in installments, never increased.
export function validateBalance(previous, balance) {
  if (!Number.isFinite(balance) || balance < Math.min(0, previous)) {
    throw new WalletError('Số dư ví không đủ để thực hiện thao tác này.');
  }
}

// A shared write on each wallet makes concurrent debits conflict and retry.
// Validate the final ledger before commit, including both legs of transfers.
export async function withWalletWrite(ids, write) {
  if (!ids.length) return write();
  return mongoose.connection.transaction(async (session) => {
    const wallets = [...new Set(ids)].sort();
    const previous = new Map();
    for (const id of wallets) {
      const lock = await Account.collection.updateOne(
        { id }, { $inc: { balance_revision: 1 } }, { session }
      );
      if (!lock.matchedCount) throw new WalletError('Không tìm thấy ví.');
      previous.set(id, await getAccountBalance(id));
    }
    const result = await write();
    for (const id of wallets) {
      validateBalance(previous.get(id), await getAccountBalance(id));
    }
    return result;
  });
}
