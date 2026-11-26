import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

async function sampleDocs() {
  await mongoose.connect(process.env.MONGODB_URI, { dbName: 'homeflow' });
  const db = mongoose.connection.db;
  const collections = ['profiles', 'households', 'household_members', 'accounts', 'categories', 'transactions', 'transaction_transfers', 'tasks', 'debts'];
  
  for (const name of collections) {
    const doc = await db.collection(name).findOne({});
    console.log(`\n=== SAMPLE DOCUMENT: ${name} ===`);
    console.log(doc ? JSON.stringify(doc, null, 2) : '(empty collection)');
  }
  await mongoose.disconnect();
}

sampleDocs();

